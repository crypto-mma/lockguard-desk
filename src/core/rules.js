// Rule Engine & Deterministic Event Hashing for LockGuard Desk:
// 1. Lockup Warning (LOCKUP_WARNING): D-7 / D-1 / H-1 tiers + configurable LOCKUP_WARN_HOURS
// 2. Sweeper Outflow Guard (SWEEPER_ALERT): full chronological 60-minute sliding window across
//    ALL outgoing payments to detect rapid outflow >= SWEEPER_THRESHOLD_PCT (default 85%)
//    to address(es) outside ALLOWED_RECIPIENTS (even when followed later by benign payments)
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

/** 2026-12-23T09:31:00.000Z -> 2026-12-23 09:31 UTC */
export function formatUtcMinute(iso) {
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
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
        summary: `Claimable balance ${cb.amount.toFixed(2)} ${cb.asset} unlocks at ${formatUtcMinute(cb.unlockAtIso)} (in ${hoursStr} when checked, ${tier})`,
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
 * Evaluates ALL outgoing payments using a chronological sliding window (default 60 minutes).
 * Detects the newest rapid outflow >= thresholdPct (default 85%) of pre-window available balance
 * directed to recipient(s) outside ALLOWED_RECIPIENTS, even if followed hours later by
 * small benign transactions.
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
  const allOutgoing = payments
    .filter((p) => p.direction === 'OUT' && Number(p.amount) > 0)
    .map((p) => ({
      ...p,
      amount: Number(p.amount),
      tsMs: Date.parse(p.createdAt || snapshot.fetchedAt || ''),
    }))
    .filter((p) => Number.isFinite(p.tsMs))
    .sort((a, b) => a.tsMs - b.tsMs);

  if (allOutgoing.length === 0) {
    return {
      status: 'PROTECTED',
      anomalyCount: 0,
      maxOutflowRatioPct: 0,
      peakWindow: null,
      events: [],
    };
  }

  const unauthorized = allOutgoing.filter((p) => !allowedSet.has(String(p.to || '').toUpperCase()));
  if (unauthorized.length === 0) {
    return {
      status: 'PROTECTED',
      anomalyCount: 0,
      maxOutflowRatioPct: 0,
      peakWindow: null,
      events: [],
    };
  }

  const windowMs = windowMinutes * 60 * 1000;
  const currentAvail = Math.max(0, Number(snapshot.availableBalance) || 0);

  // Outgoing total strictly after the window. The window already holds every unapproved payment
  // sharing its last timestamp, so those must not be added again: Horizon lists same-second
  // payments newest first and their order inside that second does not matter here.
  const outgoingAfter = (endTsMs) =>
    allOutgoing.reduce((sum, p) => (p.tsMs > endTsMs ? sum + p.amount : sum), 0);

  // The newest window over the threshold wins, so an old drain in the history never hides a new
  // one. With nothing over the threshold, keep the highest ratio.
  const isOverThreshold = (w) => w.outflowTotalPi >= minOutflowPi && w.ratioPct >= thresholdPct;
  const isBetterWindow = (next, current) => {
    if (!current) return true;
    const nextHit = isOverThreshold(next);
    if (nextHit !== isOverThreshold(current)) return nextHit;
    if (nextHit && next.windowEnd !== current.windowEnd) return next.windowEnd > current.windowEnd;
    if (next.ratioPct !== current.ratioPct) return next.ratioPct > current.ratioPct;
    return next.outflowTotalPi > current.outflowTotalPi;
  };

  let best = null;
  let right = 0;
  let runningTotal = 0;

  for (let left = 0; left < unauthorized.length; left += 1) {
    while (right < unauthorized.length && unauthorized[right].tsMs - unauthorized[left].tsMs <= windowMs) {
      runningTotal += unauthorized[right].amount;
      right += 1;
    }

    const slice = unauthorized.slice(left, right);
    const windowStartMs = slice[0].tsMs;
    const lastTx = slice[slice.length - 1];
    const windowEndMs = lastTx.tsMs;
    const preBalance = currentAvail + outgoingAfter(windowEndMs) + runningTotal;
    const ratioPct = preBalance > 0 ? Number(((runningTotal / preBalance) * 100).toFixed(2)) : 0;

    const candidate = {
      windowStart: new Date(windowStartMs).toISOString(),
      windowEnd: new Date(windowEndMs).toISOString(),
      outflowTotalPi: Number(runningTotal.toFixed(7)),
      preBalancePi: Number(preBalance.toFixed(7)),
      ratioPct,
      paymentIds: slice.map((p) => p.id || p.transactionHash || ''),
      recipients: [...new Set(slice.map((p) => p.to).filter(Boolean))],
      txCount: slice.length,
      latestTx: lastTx,
    };
    if (isBetterWindow(candidate, best)) best = candidate;

    runningTotal -= unauthorized[left].amount;
  }

  if (best && isOverThreshold(best)) {
    const topTx = best.latestTx;
    const eventHash = computeEventHash([
      sourceMode,
      'SWEEPER_ALERT',
      snapshot.publicKey,
      best.paymentIds.join(','),
      best.outflowTotalPi.toFixed(4),
      best.recipients.join(','),
    ]);

    const event = {
      eventHash,
      sourceMode,
      eventType: 'SWEEPER_ALERT',
      severity: 'ALERT',
      publicKey: snapshot.publicKey,
      summary: `Sweeper outflow detected: ${best.outflowTotalPi.toFixed(2)} Pi (${best.ratioPct}% of pre-window balance) sent to ${best.recipients.length} non-allowlisted address(es), last payment ${formatUtcMinute(best.windowEnd)}`,
      timestamp: topTx.createdAt || snapshot.fetchedAt,
      explorerUrl: topTx.explorerUrl || snapshot.explorerAccountUrl,
      metadata: {
        outflowTotalPi: best.outflowTotalPi,
        outflowPi: best.outflowTotalPi,
        preBalancePi: best.preBalancePi,
        remainingBalancePi: Number(currentAvail.toFixed(7)),
        ratioPct: best.ratioPct,
        outflowRatioPct: best.ratioPct,
        thresholdPct,
        windowMinutes,
        windowStart: best.windowStart,
        windowEnd: best.windowEnd,
        paymentIds: best.paymentIds,
        txCount: best.txCount,
        recipients: best.recipients,
        latestTxHash: topTx.transactionHash || null,
      },
    };

    const { latestTx: _unused, ...peakWindow } = best;
    return {
      status: 'ALERT',
      anomalyCount: 1,
      maxOutflowRatioPct: best.ratioPct,
      peakWindow,
      events: [event],
    };
  }

  const peakWindow = best
    ? {
        windowStart: best.windowStart,
        windowEnd: best.windowEnd,
        outflowTotalPi: best.outflowTotalPi,
        preBalancePi: best.preBalancePi,
        ratioPct: best.ratioPct,
        paymentIds: best.paymentIds,
        txCount: best.txCount,
        recipients: best.recipients,
      }
    : null;

  return {
    status: 'PROTECTED',
    anomalyCount: 0,
    maxOutflowRatioPct: best ? best.ratioPct : 0,
    peakWindow,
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
