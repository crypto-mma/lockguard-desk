#!/usr/bin/env node
// Real Pi Mainnet Active Public Key Census (`make census`)
// Discovers 30 to 50 distinct active Mainnet G... public keys from public Horizon endpoints,
// evaluates claimable balance lockup predicates via src/core/predicate.js and 60-minute
// sliding-window sweeper alerts via src/core/rules.js, and writes bench/mainnet-census.json.
// Strictly read-only, zero secrets, rate-limit paced against Horizon x-ratelimit-limit (101/min).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_EXPLORER_BASE, DEFAULT_HORIZON_URL, SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';
import { validatePublicKey } from '../src/core/guard.js';
import { parseClaimableBalanceForAccount } from '../src/core/predicate.js';
import { evaluateSweeperRule } from '../src/core/rules.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUTPUT = path.join(REPO_ROOT, 'bench', 'mainnet-census.json');

export function shortKey(publicKey) {
  const s = String(publicKey || '');
  if (s.length <= 12) return s;
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

export function classifyUnlockHorizon(secondsUntilUnlock) {
  if (typeof secondsUntilUnlock !== 'number' || !Number.isFinite(secondsUntilUnlock) || secondsUntilUnlock <= 0) {
    return null;
  }
  const hours = secondsUntilUnlock / 3600;
  if (hours <= 24) return '<=24h';
  const days = hours / 24;
  if (days <= 7) return '1-7d';
  if (days <= 30) return '7-30d';
  if (days <= 365) return '30-365d';
  return '>365d';
}

export function classifyOutflowRatioBucket(ratioPct) {
  const r = Number(ratioPct) || 0;
  if (r <= 0) return '0%';
  if (r < 25) return '0-25%';
  if (r < 50) return '25-50%';
  if (r < 85) return '50-85%';
  return '>=85%';
}

export function percentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export function aggregateCensusAccounts(accountResults) {
  const predicateStates = {
    LOCKED: 0,
    CLAIMABLE_NOW: 0,
    EXPIRED: 0,
    UNCLAIMABLE: 0,
    UNKNOWN: 0,
  };
  const predicateKinds = {};
  const unlockHorizons = {
    '<=24h': 0,
    '1-7d': 0,
    '7-30d': 0,
    '30-365d': 0,
    '>365d': 0,
  };
  const outflowRatioBuckets = {
    '0%': 0,
    '0-25%': 0,
    '25-50%': 0,
    '50-85%': 0,
    '>=85%': 0,
  };

  let totalClaimableBalances = 0;
  let accountsWithClaimables = 0;
  let accountsWithOutgoing7d = 0;
  let totalOutgoingPayments7d = 0;
  let naiveBaselineAlerts = 0;
  let lockguardSweeperAlerts = 0;
  const maxRatiosAll = [];
  const maxRatiosOutgoing = [];

  for (const acc of accountResults) {
    if (acc.claimableBalancesCount > 0) accountsWithClaimables += 1;
    totalClaimableBalances += acc.claimableBalancesCount;

    for (const [st, cnt] of Object.entries(acc.predicateStates || {})) {
      predicateStates[st] = (predicateStates[st] || 0) + cnt;
    }
    for (const [kind, cnt] of Object.entries(acc.predicateKinds || {})) {
      predicateKinds[kind] = (predicateKinds[kind] || 0) + cnt;
    }
    for (const [bucket, cnt] of Object.entries(acc.unlockHorizons || {})) {
      unlockHorizons[bucket] = (unlockHorizons[bucket] || 0) + cnt;
    }

    if (acc.outgoingPayments7d > 0) {
      accountsWithOutgoing7d += 1;
      maxRatiosOutgoing.push(acc.maxOutflowRatioPct);
    }
    maxRatiosAll.push(acc.maxOutflowRatioPct);

    totalOutgoingPayments7d += acc.outgoingPayments7d;
    naiveBaselineAlerts += acc.outgoingPayments7d;
    if (acc.lockguardAlert) {
      lockguardSweeperAlerts += acc.anomalyCount;
    }

    const rBucket = classifyOutflowRatioBucket(acc.maxOutflowRatioPct);
    outflowRatioBuckets[rBucket] = (outflowRatioBuckets[rBucket] || 0) + 1;
  }

  const parsedKnownCount = totalClaimableBalances - (predicateStates.UNKNOWN || 0);
  const parseCompletenessPct = totalClaimableBalances > 0
    ? Number(((parsedKnownCount / totalClaimableBalances) * 100).toFixed(2))
    : 100;

  const naiveAlertRatePct = totalOutgoingPayments7d > 0 ? 100 : 0;
  const lockguardAlertRatePct = totalOutgoingPayments7d > 0
    ? Number(((lockguardSweeperAlerts / totalOutgoingPayments7d) * 100).toFixed(2))
    : 0;
  const alertNoiseReductionPct = naiveBaselineAlerts > 0
    ? Number((((naiveBaselineAlerts - lockguardSweeperAlerts) / naiveBaselineAlerts) * 100).toFixed(2))
    : 0;

  return {
    claimableLockups: {
      accountsWithClaimables,
      totalClaimableBalancesInspected: totalClaimableBalances,
      parseCompletenessPct,
      states: predicateStates,
      predicateKinds,
      unlockTimeHorizons: unlockHorizons,
    },
    sweeperAudit: {
      windowDays: 7,
      slidingWindowMinutes: 60,
      sweeperThresholdPct: 85,
      accountsWithOutgoing7d,
      totalOutgoingPayments7d,
      naiveBaselineAlerts,
      naiveBaselineAlertRatePct: naiveAlertRatePct,
      lockguardSweeperAlerts,
      lockguardAlertRatePct,
      alertNoiseReductionPct,
      maxOutflowRatioDistributionAllAccounts: outflowRatioBuckets,
      maxOutflowRatioStatsOutgoingAccounts: {
        count: maxRatiosOutgoing.length,
        minPct: maxRatiosOutgoing.length ? Math.min(...maxRatiosOutgoing) : 0,
        p50Pct: percentile(maxRatiosOutgoing, 50),
        p95Pct: percentile(maxRatiosOutgoing, 95),
        maxPct: maxRatiosOutgoing.length ? Math.max(...maxRatiosOutgoing) : 0,
      },
    },
  };
}

function parseCensusArgs(argv = process.argv.slice(2)) {
  const opts = {
    targetAccounts: 45,
    delayMs: 850,
    output: DEFAULT_OUTPUT,
    horizonUrl: DEFAULT_HORIZON_URL,
    claimablesLimit: 50,
    paymentsLimit: 50,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--target' && next !== undefined) {
      opts.targetAccounts = Math.min(50, Math.max(30, Number.parseInt(next, 10) || 45));
      i += 1;
    } else if (arg === '--delay-ms' && next !== undefined) {
      opts.delayMs = Math.max(500, Number.parseInt(next, 10) || 850);
      i += 1;
    } else if (arg === '--output' && next !== undefined) {
      opts.output = path.resolve(next);
      i += 1;
    } else if (arg === '--horizon-url' && next !== undefined) {
      opts.horizonUrl = next.replace(/\/+$/, '');
      i += 1;
    }
  }
  return opts;
}

class PacedHorizonFetcher {
  constructor({ baseUrl, delayMs = 850, timeoutMs = 10000, maxRetries = 4, maxTimeoutRetries = 1 }) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.delayMs = delayMs;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.maxTimeoutRetries = maxTimeoutRetries;
    this.lastRequestAtMs = 0;
    this.totalRequests = 0;
    this.http429Retries = 0;
    this.http5xxRetries = 0;
    this.timeoutCount = 0;
    this.rateLimitLimit = null;
    this.rateLimitRemaining = null;
    this.latestLedger = null;
  }

  async _pace() {
    const dynamicDelay = (this.rateLimitRemaining !== null && this.rateLimitRemaining <= 15)
      ? Math.max(this.delayMs, 1500)
      : this.delayMs;
    const elapsed = Date.now() - this.lastRequestAtMs;
    if (this.lastRequestAtMs > 0 && elapsed < dynamicDelay) {
      await new Promise((r) => setTimeout(r, dynamicDelay - elapsed));
    }
    this.lastRequestAtMs = Date.now();
  }

  async getJson(pathname) {
    const url = `${this.baseUrl}${pathname}`;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      await this._pace();
      this.totalRequests += 1;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/hal+json, application/json' },
          signal: controller.signal,
        });
        clearTimeout(timer);

        const rl = res.headers.get('x-ratelimit-limit');
        const rem = res.headers.get('x-ratelimit-remaining');
        const ledger = res.headers.get('latest-ledger');
        if (rl !== null) this.rateLimitLimit = Number(rl);
        if (rem !== null) this.rateLimitRemaining = Number(rem);
        if (ledger !== null) this.latestLedger = Number(ledger);

        if (res.status === 429) {
          this.http429Retries += 1;
          const retryAfter = Number.parseInt(res.headers.get('retry-after') || '', 10);
          const backoffSec = Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter
            : Math.min(60, Math.pow(2, attempt + 1) * 3);
          console.warn(`[census] HTTP 429 on ${pathname} (attempt ${attempt + 1}/${this.maxRetries + 1}), backing off ${backoffSec}s`);
          if (attempt < this.maxRetries) {
            await new Promise((r) => setTimeout(r, backoffSec * 1000));
            continue;
          }
          throw new Error(`HTTP 429 exhausted retries on ${pathname}`);
        }

        if (res.status >= 500) {
          this.http5xxRetries += 1;
          const backoffSec = Math.min(30, Math.pow(2, attempt + 1) * 2);
          console.warn(`[census] HTTP ${res.status} on ${pathname} (attempt ${attempt + 1}/${this.maxRetries + 1}), backing off ${backoffSec}s`);
          if (attempt < this.maxRetries) {
            await new Promise((r) => setTimeout(r, backoffSec * 1000));
            continue;
          }
          throw new Error(`HTTP ${res.status} exhausted retries on ${pathname}`);
        }

        if (res.status === 404) {
          return { notFound: true, data: null };
        }

        if (!res.ok) {
          throw new Error(`HTTP ${res.status} on ${pathname}`);
        }

        const data = await res.json();
        return { notFound: false, data };
      } catch (err) {
        clearTimeout(timer);
        if (err?.name === 'AbortError') {
          this.timeoutCount += 1;
          if (attempt < this.maxTimeoutRetries) {
            console.warn(`[census] Timeout (${this.timeoutMs}ms) on ${pathname}, retrying once in 2s`);
            await new Promise((r) => setTimeout(r, 2000));
            continue;
          }
          throw new Error(`Request timeout (${this.timeoutMs}ms) on ${pathname}`);
        }
        if (attempt < this.maxRetries && /fetch failed/i.test(String(err?.message))) {
          const backoffSec = Math.min(20, Math.pow(2, attempt + 1) * 2);
          console.warn(`[census] Transient network error on ${pathname}: ${err.message}, retrying in ${backoffSec}s`);
          await new Promise((r) => setTimeout(r, backoffSec * 1000));
          continue;
        }
        throw err;
      }
    }
    throw new Error(`Exhausted retries for ${pathname}`);
  }
}

function isValidGKey(candidate) {
  if (typeof candidate !== 'string' || !candidate.startsWith('G') || candidate.length !== 56) {
    return false;
  }
  return validatePublicKey(candidate).ok;
}

async function discoverCandidateAccounts(fetcher, targetAccounts) {
  const fromPayments = [];
  const fromClaimables = [];
  const seen = new Set();

  const addCandidate = (pk, bucket) => {
    if (!isValidGKey(pk) || seen.has(pk)) return false;
    seen.add(pk);
    bucket.push(pk);
    return true;
  };

  addCandidate(SAMPLE_MAINNET_PUBLIC_KEY, fromClaimables);

  // 1. Recent global payments (active senders and receivers)
  const payRes = await fetcher.getJson('/payments?limit=200&order=desc');
  const payRecords = Array.isArray(payRes.data?._embedded?.records) ? payRes.data._embedded.records : [];
  for (const rec of payRecords) {
    const sender = rec.from || rec.funder;
    if (sender) addCandidate(sender, fromPayments);
  }
  // If more needed, include receivers from payments
  if (fromPayments.length < targetAccounts) {
    for (const rec of payRecords) {
      const receiver = rec.to || rec.account;
      if (receiver) addCandidate(receiver, fromPayments);
    }
  }

  // 2. Recent global claimable balances (accounts holding real lockups)
  const cbRes = await fetcher.getJson('/claimable_balances?limit=200&order=desc');
  const cbRecords = Array.isArray(cbRes.data?._embedded?.records) ? cbRes.data._embedded.records : [];
  for (const rec of cbRecords) {
    const claimants = Array.isArray(rec.claimants) ? rec.claimants : [];
    for (const c of claimants) {
      if (c?.destination) addCandidate(c.destination, fromClaimables);
    }
  }

  // Interleave payment senders and claimable balance holders so the sample is rich in both
  const ordered = [];
  const maxLen = Math.max(fromPayments.length, fromClaimables.length);
  for (let i = 0; i < maxLen && ordered.length < targetAccounts + 25; i += 1) {
    if (i < fromClaimables.length) ordered.push({ publicKey: fromClaimables[i], discoverySource: 'claimable_balances' });
    if (i < fromPayments.length) ordered.push({ publicKey: fromPayments[i], discoverySource: 'payments' });
  }

  return {
    candidates: ordered,
    discoveredFromPayments: fromPayments.length,
    discoveredFromClaimables: fromClaimables.length,
  };
}

async function inspectAccount(fetcher, publicKey, discoverySource, opts, nowMs) {
  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;

  const accRes = await fetcher.getJson(`/accounts/${encodeURIComponent(publicKey)}`);
  if (accRes.notFound) return null;

  const cbRes = await fetcher.getJson(
    `/claimable_balances?claimant=${encodeURIComponent(publicKey)}&limit=${opts.claimablesLimit}`
  );
  const payRes = await fetcher.getJson(
    `/accounts/${encodeURIComponent(publicKey)}/payments?limit=${opts.paymentsLimit}&order=desc`
  );

  const balances = Array.isArray(accRes.data?.balances) ? accRes.data.balances : [];
  const nativeEntry = balances.find((b) => b.asset_type === 'native');
  const availableBalance = Number.parseFloat(nativeEntry?.balance ?? '0') || 0;

  const rawClaimables = Array.isArray(cbRes.data?._embedded?.records) ? cbRes.data._embedded.records : [];
  const parsedClaimables = rawClaimables.map((rec) => parseClaimableBalanceForAccount(rec, publicKey, nowMs));

  const predicateStates = {};
  const predicateKinds = {};
  const unlockHorizons = {};
  let claimableTotalPi = 0;

  for (const cb of parsedClaimables) {
    predicateStates[cb.state] = (predicateStates[cb.state] || 0) + 1;
    predicateKinds[cb.predicateKind] = (predicateKinds[cb.predicateKind] || 0) + 1;
    if (cb.state === 'LOCKED' || cb.state === 'CLAIMABLE_NOW') {
      claimableTotalPi += cb.amount;
    }
    if (cb.state === 'LOCKED') {
      const bucket = classifyUnlockHorizon(cb.secondsUntilUnlock);
      if (bucket) unlockHorizons[bucket] = (unlockHorizons[bucket] || 0) + 1;
    }
  }

  const rawPayments = Array.isArray(payRes.data?._embedded?.records) ? payRes.data._embedded.records : [];
  const normalizedPayments = rawPayments.map((p) => {
    const isOutgoing = p.from === publicKey || (p.type === 'create_account' && p.funder === publicKey);
    const amount = Number.parseFloat(p.amount ?? p.starting_balance ?? '0') || 0;
    return {
      id: String(p.id || ''),
      type: String(p.type || 'payment'),
      createdAt: String(p.created_at || ''),
      from: p.from || p.funder || '',
      to: p.to || p.account || '',
      amount,
      asset: p.asset_type === 'native' || !p.asset_type ? 'Pi' : `${p.asset_code || 'ASSET'}`,
      direction: isOutgoing ? 'OUT' : 'IN',
      transactionHash: String(p.transaction_hash || ''),
      explorerUrl: p.transaction_hash
        ? `${DEFAULT_EXPLORER_BASE}/tx/${p.transaction_hash}`
        : `${DEFAULT_EXPLORER_BASE}/account/${publicKey}`,
    };
  });

  const recent7dPayments = normalizedPayments.filter((p) => {
    const ts = Date.parse(p.createdAt || '');
    return Number.isFinite(ts) && ts >= sevenDaysAgoMs;
  });
  const outgoing7d = recent7dPayments.filter((p) => p.direction === 'OUT' && p.amount > 0);

  const sweeperEval = evaluateSweeperRule(
    {
      sourceMode: 'LIVE_MAINNET',
      publicKey,
      fetchedAt: new Date(nowMs).toISOString(),
      availableBalance,
      payments: recent7dPayments,
      explorerAccountUrl: `${DEFAULT_EXPLORER_BASE}/account/${publicKey}`,
    },
    { sweeperThresholdPct: 85, windowMinutes: 60, allowedRecipients: [] }
  );

  return {
    accountShort: shortKey(publicKey),
    discoverySource,
    availableBalancePi: Number(availableBalance.toFixed(4)),
    claimableTotalPi: Number(claimableTotalPi.toFixed(4)),
    claimableBalancesCount: parsedClaimables.length,
    predicateStates,
    predicateKinds,
    unlockHorizons,
    paymentsFetched: normalizedPayments.length,
    outgoingPayments7d: outgoing7d.length,
    maxOutflowRatioPct: sweeperEval.maxOutflowRatioPct,
    lockguardAlert: sweeperEval.status === 'ALERT',
    anomalyCount: sweeperEval.anomalyCount,
    peakWindowTxCount: sweeperEval.peakWindow?.paymentIds?.length ?? 0,
  };
}

async function main() {
  const opts = parseCensusArgs(process.argv.slice(2));
  const startedMs = Date.now();
  const measuredAt = new Date(startedMs).toISOString();
  console.log(`[census] Starting live Pi Mainnet census: target=${opts.targetAccounts} accounts, delay=${opts.delayMs}ms, horizon=${opts.horizonUrl}`);

  const fetcher = new PacedHorizonFetcher({
    baseUrl: opts.horizonUrl,
    delayMs: opts.delayMs,
  });

  const discovery = await discoverCandidateAccounts(fetcher, opts.targetAccounts);
  console.log(
    `[census] Discovered ${discovery.candidates.length} candidate keys ` +
    `(payments=${discovery.discoveredFromPayments}, claimable_balances=${discovery.discoveredFromClaimables})`
  );

  const accounts = [];
  let skippedNotFound = 0;
  let skippedErrors = 0;

  for (const item of discovery.candidates) {
    if (accounts.length >= opts.targetAccounts) break;
    try {
      const res = await inspectAccount(fetcher, item.publicKey, item.discoverySource, opts, Date.now());
      if (!res) {
        skippedNotFound += 1;
        continue;
      }
      accounts.push(res);
      if (accounts.length % 10 === 0 || accounts.length === opts.targetAccounts) {
        console.log(
          `[census] Progress: ${accounts.length}/${opts.targetAccounts} accounts inspected ` +
          `(reqs=${fetcher.totalRequests}, 429retries=${fetcher.http429Retries}, remaining=${fetcher.rateLimitRemaining})`
        );
      }
    } catch (err) {
      skippedErrors += 1;
      console.warn(`[census] Skipped ${shortKey(item.publicKey)}: ${err.message}`);
    }
  }

  const aggregated = aggregateCensusAccounts(accounts);
  const elapsedSec = Number(((Date.now() - startedMs) / 1000).toFixed(2));

  const report = {
    censusVersion: '1.0.0',
    sourceMode: 'LIVE_MAINNET',
    measuredAt,
    elapsedSec,
    nodeVersion: process.version,
    horizonUrl: opts.horizonUrl,
    latestLedger: fetcher.latestLedger,
    rateLimitHeader: fetcher.rateLimitLimit,
    pacing: {
      delayMs: opts.delayMs,
      totalHorizonRequests: fetcher.totalRequests,
      http429Retries: fetcher.http429Retries,
      http5xxRetries: fetcher.http5xxRetries,
      timeoutCount: fetcher.timeoutCount,
    },
    sampling: {
      targetAccounts: opts.targetAccounts,
      accountsSampled: accounts.length,
      discoveredFromPayments: discovery.discoveredFromPayments,
      discoveredFromClaimables: discovery.discoveredFromClaimables,
      skippedNotFound,
      skippedErrors,
    },
    ...aggregated,
    methodologyNote: 'Point-in-time public Pi Mainnet Horizon sample using only public G... keys without ground-truth compromise labels. Reports directly measured claimable balance predicate parse completeness and 60-minute sliding-window alert noise reduction versus a naive every-outgoing-payment baseline, without claiming unverified attack ground truth.',
    accounts,
  };

  fs.mkdirSync(path.dirname(opts.output), { recursive: true });
  fs.writeFileSync(opts.output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(`[census] Completed in ${elapsedSec}s: n=${accounts.length} accounts`);
  console.log(`[census] Claimable balances inspected: ${report.claimableLockups.totalClaimableBalancesInspected} (parse completeness ${report.claimableLockups.parseCompletenessPct}%)`);
  console.log(`[census] 7d outgoing payments: ${report.sweeperAudit.totalOutgoingPayments7d} | naive alerts: ${report.sweeperAudit.naiveBaselineAlerts} | LockGuard alerts: ${report.sweeperAudit.lockguardSweeperAlerts} | noise reduction: ${report.sweeperAudit.alertNoiseReductionPct}%`);
  console.log(`[census] Wrote ${opts.output}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error('[census] Fatal error:', err);
    process.exit(1);
  });
}
