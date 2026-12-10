// Rule Engine & Deterministic Event Hashing for LockGuard Desk:
// 1. Lockup Warning (LOCKUP_WARNING): D-7 / D-1 / H-1 tiers + configurable LOCKUP_WARN_HOURS
// 2. Sweeper Outflow Guard (SWEEPER_ALERT): >= SWEEPER_THRESHOLD_PCT (default 85%) outflow
//    to address(es) outside ALLOWED_RECIPIENTS
// 3. Node :31400 Health (NODE_DOWN / NODE_RECOVERED): tracks outage start and seals
//    downtime duration receipt on recovery.

import crypto from 'node:crypto';

export function computeEventHash(parts) {
  const canonical = JSON.stringify(parts);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function classifyLockupTier(secondsUntilUnlock, warnHours = 24) {
  if (secondsUntilUnlock === null || secondsUntilUnlock === undefined) return null;
  if (secondsUntilUnlock <= 0) return 'CLAIMABLE_NOW';
  const hours = secondsUntilUnlock / 3600;
  if (hours <= 1) return 'H-1';
  if (hours <= warnHours) return `T-${Math.ceil(hours)}h`;
  if (hours <= 24) return 'D-1';
  if (hours <= 24 * 7) return 'D-7';
  return null;
}

/**
 * Evaluates claimable balances for upcoming lockup unlocks.
 */
export function evaluateLockupRules(snapshot, options = {}) {
  const warnHours = options.lockupWarnHours ?? 24;
  const includeD7 = options.includeD7 ?? true;
  const sourceMode = snapshot.sourceMode || 'LIVE_MAINNET';
  const events = [];

  for (const cb of snapshot.claimableBalances || []) {
    if (cb.state !== 'LOCKED' || typeof cb.secondsUntilUnlock !== 'number') continue;
    const hoursLeft = cb.secondsUntilUnlock / 3600;
    const withinPrimaryWindow = hoursLeft <= warnHours;
    const withinD7 = includeD7 && hoursLeft <= 24 * 7;

    if (withinPrimaryWindow || withinD7) {
      const tier = classifyLockupTier(cb.secondsUntilUnlock, warnHours);
      const severity = hoursLeft <= 1 ? 'ALERT' : (withinPrimaryWindow ? 'WARN' : 'INFO');
      const hoursStr = hoursLeft >= 24
        ? `${Math.floor(hoursLeft / 24)}d ${Math.floor(hoursLeft % 24)}h`
        : `${Math.floor(hoursLeft)}h ${Math.floor((cb.secondsUntilUnlock % 3600) / 60)}m`;

      const eventHash = computeEventHash([
        sourceMode,
        'LOCKUP_WARNING',
        snapshot.publicKey,
        cb.id,
        tier,
        cb.unlockAtEpoch,
      ]);

      events.push({
        eventHash,
        sourceMode,
        eventType: 'LOCKUP_WARNING',
        severity,
        publicKey: snapshot.publicKey,
        summary: `Claimable balance ${cb.amount.toFixed(2)} ${cb.asset} unlocks in ${hoursStr} (${tier})`,
        timestamp: snapshot.fetchedAt,
        explorerUrl: snapshot.explorerAccountUrl,
        metadata: {
          claimableBalanceId: cb.id,
          amount: cb.amount,
          asset: cb.asset,
          predicateKind: cb.predicateKind,
          unlockAtIso: cb.unlockAtIso,
          secondsUntilUnlock: cb.secondsUntilUnlock,
          tier,
          warnHours,
        },
      });
    }
  }

  return events;
}

/**
 * Evaluates recent outgoing payments against the Sweeper Outflow heuristic.
 * Flags rapid outflow >= thresholdPct (default 85%) of pre-outflow available balance
 * directed to recipient(s) outside ALLOWED_RECIPIENTS within a sliding window (default 60m).
 */
export function evaluateSweeperRule(snapshot, options = {}) {
  const thresholdPct = options.sweeperThresholdPct ?? 85;
  const windowMinutes = options.windowMinutes ?? 60;
  const minOutflowPi = options.minOutflowPi ?? 1;
  const allowedSet = new Set(
    (options.allowedRecipients || []).map((k) => String(k).trim().toUpperCase()).filter(Boolean)
  );
  const sourceMode = snapshot.sourceMode || 'LIVE_MAINNET';

  const payments = Array.isArray(snapshot.payments) ? snapshot.payments : [];
  const outgoing = payments.filter((p) => p.direction === 'OUT' && p.amount > 0);

  if (outgoing.length === 0) {
    return {
      status: 'PROTECTED',
      anomalyCount: 0,
      maxOutflowRatioPct: 0,
      events: [],
    };
  }

  const unauthorizedOutgoing = outgoing.filter((p) => !allowedSet.has(String(p.to || '').toUpperCase()));
  if (unauthorizedOutgoing.length === 0) {
    return {
      status: 'PROTECTED',
      anomalyCount: 0,
      maxOutflowRatioPct: 0,
      events: [],
    };
  }

  // Group unauthorized outflows within sliding window from the most recent outgoing tx
  const sorted = [...unauthorizedOutgoing].sort(
    (a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0)
  );
  const anchorMs = Date.parse(sorted[0].createdAt || snapshot.fetchedAt || Date.now());
  const windowMs = windowMinutes * 60 * 1000;
  const burst = sorted.filter((p) => {
    const ts = Date.parse(p.createdAt || 0);
    return Number.isFinite(ts) && anchorMs - ts <= windowMs;
  });

  const burstTotal = burst.reduce((sum, p) => sum + p.amount, 0);
  const currentAvail = Number(snapshot.availableBalance) || 0;
  // Reconstruct estimated pre-outflow balance: current available + burst outflow
  const preBalance = currentAvail + burstTotal;
  const outflowRatioPct = preBalance > 0 ? Number(((burstTotal / preBalance) * 100).toFixed(2)) : 0;

  if (burstTotal >= minOutflowPi && outflowRatioPct >= thresholdPct) {
    const uniqueRecipients = [...new Set(burst.map((p) => p.to))];
    const topTx = burst[0];
    const eventHash = computeEventHash([
      sourceMode,
      'SWEEPER_ALERT',
      snapshot.publicKey,
      topTx.id || topTx.transactionHash,
      burstTotal.toFixed(4),
      uniqueRecipients.join(','),
    ]);

    const event = {
      eventHash,
      sourceMode,
      eventType: 'SWEEPER_ALERT',
      severity: 'ALERT',
      publicKey: snapshot.publicKey,
      summary: `Sweeper outflow detected: ${burstTotal.toFixed(2)} Pi (${outflowRatioPct}% of available balance) sent to ${uniqueRecipients.length} non-allowlisted address(es)`,
      timestamp: topTx.createdAt || snapshot.fetchedAt,
      explorerUrl: topTx.explorerUrl || snapshot.explorerAccountUrl,
      metadata: {
        outflowPi: Number(burstTotal.toFixed(7)),
        preBalancePi: Number(preBalance.toFixed(7)),
        remainingBalancePi: Number(currentAvail.toFixed(7)),
        outflowRatioPct,
        thresholdPct,
        txCount: burst.length,
        recipients: uniqueRecipients,
        latestTxHash: topTx.transactionHash || null,
      },
    };

    return {
      status: 'ALERT',
      anomalyCount: 1,
      maxOutflowRatioPct: outflowRatioPct,
      events: [event],
    };
  }

  return {
    status: 'PROTECTED',
    anomalyCount: 0,
    maxOutflowRatioPct: outflowRatioPct,
    events: [],
  };
}

/**
 * Stateful Node :31400 downtime tracker that produces NODE_DOWN on transition to
 * UNREACHABLE and NODE_RECOVERED (with exact downtimeDurationSec) on transition back to REACHABLE.
 */
export class NodeHealthTracker {
  constructor() {
    this.downSinceMs = null;
    this.lastStatus = null;
    this.lastProbe = null;
  }

  reset() {
    this.downSinceMs = null;
    this.lastStatus = null;
    this.lastProbe = null;
  }

  evaluate(probeResult, { sourceMode = 'LIVE_MAINNET', nowMs = Date.now() } = {}) {
    this.lastProbe = probeResult;
    const events = [];

    if (probeResult.status === 'UNREACHABLE') {
      if (this.downSinceMs === null) {
        this.downSinceMs = nowMs;
        const tsIso = probeResult.checkedAt || new Date(nowMs).toISOString();
        const eventHash = computeEventHash([
          sourceMode,
          'NODE_DOWN',
          probeResult.host,
          probeResult.port,
          Math.floor(this.downSinceMs / 1000),
        ]);
        events.push({
          eventHash,
          sourceMode,
          eventType: 'NODE_DOWN',
          severity: 'ALERT',
          publicKey: null,
          summary: `Node ${probeResult.host}:${probeResult.port} unreachable (${probeResult.code || 'DOWN'})`,
          timestamp: tsIso,
          explorerUrl: null,
          metadata: {
            host: probeResult.host,
            port: probeResult.port,
            code: probeResult.code || 'UNREACHABLE',
            downSinceIso: new Date(this.downSinceMs).toISOString(),
          },
        });
      }
      this.lastStatus = 'UNREACHABLE';
      return events;
    }

    if (probeResult.status === 'REACHABLE') {
      if (this.downSinceMs !== null) {
        const downtimeMs = Math.max(0, nowMs - this.downSinceMs);
        const downtimeSec = Math.round(downtimeMs / 1000);
        const tsIso = probeResult.checkedAt || new Date(nowMs).toISOString();
        const eventHash = computeEventHash([
          sourceMode,
          'NODE_RECOVERED',
          probeResult.host,
          probeResult.port,
          Math.floor(this.downSinceMs / 1000),
          downtimeSec,
        ]);
        events.push({
          eventHash,
          sourceMode,
          eventType: 'NODE_RECOVERED',
          severity: 'OK',
          publicKey: null,
          summary: `Node ${probeResult.host}:${probeResult.port} recovered (${probeResult.latencyMs}ms RTT) after ${downtimeSec}s downtime`,
          timestamp: tsIso,
          explorerUrl: null,
          metadata: {
            host: probeResult.host,
            port: probeResult.port,
            latencyMs: probeResult.latencyMs,
            downSinceIso: new Date(this.downSinceMs).toISOString(),
            recoveredAtIso: tsIso,
            downtimeDurationSec: downtimeSec,
          },
        });
        this.downSinceMs = null;
      }
      this.lastStatus = 'REACHABLE';
      return events;
    }

    this.lastStatus = probeResult.status;
    return events;
  }
}
