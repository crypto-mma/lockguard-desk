// Live Pi Mainnet Horizon API Client with exponential backoff and DEGRADED(Horizon) state.
// Queries /accounts/{id}, /claimable_balances?claimant={id}, and /accounts/{id}/payments.

import { parseClaimableBalanceForAccount } from './predicate.js';
import { DEFAULT_EXPLORER_BASE, DEFAULT_HORIZON_URL } from '../config.js';

export class HorizonClient {
  constructor(options = {}) {
    this.baseUrl = (options.baseUrl || DEFAULT_HORIZON_URL).replace(/\/+$/, '');
    this.explorerBase = (options.explorerBase || DEFAULT_EXPLORER_BASE).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.pollIntervalSec = Math.max(10, options.pollIntervalSec ?? 10);

    this.state = {
      status: 'UNKNOWN', // OK | DEGRADED(Horizon) | UNKNOWN
      lastCheckedAt: null,
      lastHealthyAt: null,
      lastLatencyMs: null,
      lastError: null,
      consecutiveFailures: 0,
      backoffUntilMs: 0,
      rateLimitLimit: null,
      rateLimitRemaining: null,
      latestLedger: null,
    };
  }

  getHealth() {
    return {
      ...this.state,
      degraded: this.state.status !== 'OK' && this.state.status !== 'UNKNOWN',
      pollIntervalSec: this.pollIntervalSec,
    };
  }

  recordSuccess(latencyMs, headers = null) {
    const nowIso = new Date().toISOString();
    this.state.status = 'OK';
    this.state.lastCheckedAt = nowIso;
    this.state.lastHealthyAt = nowIso;
    this.state.lastLatencyMs = latencyMs;
    this.state.lastError = null;
    this.state.consecutiveFailures = 0;
    this.state.backoffUntilMs = 0;
    if (headers && typeof headers.get === 'function') {
      const rl = headers.get('x-ratelimit-limit');
      const rem = headers.get('x-ratelimit-remaining');
      const ledger = headers.get('latest-ledger');
      if (rl !== null) this.state.rateLimitLimit = Number(rl);
      if (rem !== null) this.state.rateLimitRemaining = Number(rem);
      if (ledger !== null) this.state.latestLedger = Number(ledger);
    }
  }

  recordFailure(reason, httpStatus = null, retryAfterSec = null) {
    const nowMs = Date.now();
    this.state.consecutiveFailures += 1;
    const expSec = Math.min(300, Math.pow(2, this.state.consecutiveFailures) * 5);
    const delaySec = retryAfterSec ? Math.max(retryAfterSec, expSec) : expSec;
    this.state.status = 'DEGRADED(Horizon)';
    this.state.lastCheckedAt = new Date(nowMs).toISOString();
    this.state.lastError = httpStatus ? `HTTP ${httpStatus}: ${reason}` : String(reason);
    this.state.backoffUntilMs = nowMs + delaySec * 1000;
  }

  async fetchJson(pathname, { bypassBackoff = false } = {}) {
    const nowMs = Date.now();
    if (!bypassBackoff && this.state.backoffUntilMs > nowMs) {
      const waitSec = Math.ceil((this.state.backoffUntilMs - nowMs) / 1000);
      const err = new Error(`Horizon backoff active (${waitSec}s remaining): ${this.state.lastError || 'previous error'}`);
      err.code = 'HORIZON_BACKOFF';
      err.degraded = true;
      throw err;
    }

    const url = `${this.baseUrl}${pathname}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const start = performance.now();

    try {
      const res = await this.fetchImpl(url, {
        method: 'GET',
        headers: { Accept: 'application/hal+json, application/json' },
        signal: controller.signal,
      });
      const latencyMs = Math.round(performance.now() - start);

      if (res.status === 429) {
        const retryAfter = Number.parseInt(res.headers?.get?.('retry-after') || '', 10);
        this.recordFailure('Rate limit exceeded', 429, Number.isFinite(retryAfter) ? retryAfter : null);
        const err = new Error('Horizon rate limit (HTTP 429)');
        err.status = 429;
        err.degraded = true;
        throw err;
      }

      if (res.status >= 500) {
        this.recordFailure('Horizon upstream error', res.status);
        const err = new Error(`Horizon upstream error (HTTP ${res.status})`);
        err.status = res.status;
        err.degraded = true;
        throw err;
      }

      if (res.status === 404) {
        this.recordSuccess(latencyMs, res.headers);
        const err = new Error('Account not found on Pi Mainnet Horizon (HTTP 404)');
        err.status = 404;
        err.notFound = true;
        throw err;
      }

      if (!res.ok) {
        this.recordFailure(`Unexpected status ${res.status}`, res.status);
        const err = new Error(`Horizon HTTP ${res.status}`);
        err.status = res.status;
        err.degraded = true;
        throw err;
      }

      const data = await res.json();
      this.recordSuccess(latencyMs, res.headers);
      return { data, latencyMs, headers: res.headers };
    } catch (err) {
      if (err?.notFound || err?.degraded) {
        throw err;
      }
      const reason = err?.name === 'AbortError' ? `Request timeout (${this.timeoutMs}ms)` : (err?.message || 'Network failure');
      this.recordFailure(reason);
      const wrapped = new Error(reason);
      wrapped.degraded = true;
      wrapped.cause = err;
      throw wrapped;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Fetches account balance, claimable balances, and recent 50 payments for a public key.
   */
  async fetchAccountSnapshot(publicKey, options = {}) {
    const started = performance.now();
    const bypassBackoff = Boolean(options.bypassBackoff);
    const paymentsLimit = options.paymentsLimit ?? 50;
    const claimablesLimit = options.claimablesLimit ?? 50;

    const [accountRes, claimablesRes, paymentsRes] = await Promise.all([
      this.fetchJson(`/accounts/${encodeURIComponent(publicKey)}`, { bypassBackoff }),
      this.fetchJson(`/claimable_balances?claimant=${encodeURIComponent(publicKey)}&limit=${claimablesLimit}`, { bypassBackoff }),
      this.fetchJson(`/accounts/${encodeURIComponent(publicKey)}/payments?limit=${paymentsLimit}&order=desc`, { bypassBackoff }),
    ]);

    const nowMs = options.nowMs ?? Date.now();
    const balances = Array.isArray(accountRes.data?.balances) ? accountRes.data.balances : [];
    const nativeEntry = balances.find((b) => b.asset_type === 'native');
    const availableBalance = Number.parseFloat(nativeEntry?.balance ?? '0') || 0;

    const rawClaimables = Array.isArray(claimablesRes.data?._embedded?.records)
      ? claimablesRes.data._embedded.records
      : [];
    const claimableBalances = rawClaimables.map((rec) =>
      parseClaimableBalanceForAccount(rec, publicKey, nowMs)
    );

    const claimableTotal = claimableBalances
      .filter((c) => c.state === 'LOCKED' || c.state === 'CLAIMABLE_NOW')
      .reduce((acc, c) => acc + c.amount, 0);

    const lockedOnly = claimableBalances
      .filter((c) => c.state === 'LOCKED' && typeof c.secondsUntilUnlock === 'number')
      .sort((a, b) => a.secondsUntilUnlock - b.secondsUntilUnlock);

    const nextUnlock = lockedOnly[0] || null;

    const rawPayments = Array.isArray(paymentsRes.data?._embedded?.records)
      ? paymentsRes.data._embedded.records
      : [];

    const payments = rawPayments.map((p) => {
      const isOutgoing = p.from === publicKey || (p.type === 'create_account' && p.funder === publicKey);
      const amount = Number.parseFloat(p.amount ?? p.starting_balance ?? '0') || 0;
      const to = p.to || p.account || '';
      const from = p.from || p.funder || '';
      return {
        id: String(p.id || ''),
        type: String(p.type || 'payment'),
        createdAt: String(p.created_at || ''),
        from,
        to,
        amount,
        asset: p.asset_type === 'native' || !p.asset_type ? 'Pi' : `${p.asset_code || 'ASSET'}`,
        direction: isOutgoing ? 'OUT' : 'IN',
        transactionHash: String(p.transaction_hash || ''),
        explorerUrl: p.transaction_hash
          ? `${this.explorerBase}/tx/${p.transaction_hash}`
          : `${this.explorerBase}/account/${publicKey}`,
      };
    });

    const totalLatencyMs = Math.round(performance.now() - started);

    return {
      sourceMode: 'LIVE_MAINNET',
      publicKey,
      fetchedAt: new Date(nowMs).toISOString(),
      latencyMs: totalLatencyMs,
      availableBalance,
      claimableTotal,
      claimableBalances,
      nextUnlock,
      payments,
      explorerAccountUrl: `${this.explorerBase}/account/${publicKey}`,
      horizonHealth: this.getHealth(),
    };
  }
}
