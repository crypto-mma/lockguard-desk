// Recursive Stellar/Pi Horizon claimable_balances predicate parser.
// Supports: unconditional, abs_before (abs_before_epoch), not, and, or, rel_before.
// Never guesses unlock times for unsupported or ambiguous predicates; returns UNKNOWN.

const MAX_DEPTH = 16;

function parseEpochSeconds(predicate) {
  if (predicate.abs_before_epoch !== undefined && predicate.abs_before_epoch !== null) {
    const n = Number(predicate.abs_before_epoch);
    if (Number.isFinite(n)) return n;
  }
  if (typeof predicate.abs_before === 'string') {
    const ms = Date.parse(predicate.abs_before);
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }
  return null;
}

/**
 * Evaluates a single Horizon predicate into a time interval constraint:
 * { status: 'ALWAYS' | 'NEVER' | 'WINDOW' | 'UNKNOWN', notBeforeSec: number | null, notAfterSec: number | null, kind: string }
 *
 * Semantics:
 * - unconditional: true           -> claimable at any time [null, null]
 * - abs_before: T                 -> claimable when now < T => [null, T]
 * - not(abs_before: T)            -> claimable when now >= T => [T, null] (standard Pi lockup!)
 * - rel_before: S                 -> claimable when now < createdAt + S (if createdAt known)
 * - not(rel_before: S)            -> claimable when now >= createdAt + S (if createdAt known)
 * - and([p1, p2])                 -> intersection of intervals
 * - or([p1, p2])                  -> earliest viable unlock across branches (or ALWAYS if any branch is ALWAYS)
 * - anything unsupported/unknown  -> UNKNOWN
 */
export function evaluatePredicate(predicate, opts = {}, depth = 0) {
  if (depth > MAX_DEPTH || !predicate || typeof predicate !== 'object') {
    return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'unknown' };
  }

  const createdAtSec = typeof opts.createdAtSec === 'number' && Number.isFinite(opts.createdAtSec)
    ? opts.createdAtSec
    : null;

  if (predicate.unconditional === true) {
    return { status: 'ALWAYS', notBeforeSec: null, notAfterSec: null, kind: 'unconditional' };
  }

  if (predicate.abs_before !== undefined || predicate.abs_before_epoch !== undefined) {
    const epoch = parseEpochSeconds(predicate);
    if (epoch === null) {
      return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'abs_before_invalid' };
    }
    return { status: 'WINDOW', notBeforeSec: null, notAfterSec: epoch, kind: 'abs_before' };
  }

  if (predicate.rel_before !== undefined) {
    const rel = Number(predicate.rel_before);
    if (!Number.isFinite(rel) || createdAtSec === null) {
      return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'rel_before_no_origin' };
    }
    return { status: 'WINDOW', notBeforeSec: null, notAfterSec: createdAtSec + rel, kind: 'rel_before' };
  }

  if (predicate.not && typeof predicate.not === 'object') {
    const inner = evaluatePredicate(predicate.not, opts, depth + 1);
    if (inner.status === 'ALWAYS') {
      return { status: 'NEVER', notBeforeSec: null, notAfterSec: null, kind: 'not_unconditional' };
    }
    if (inner.status === 'NEVER') {
      return { status: 'ALWAYS', notBeforeSec: null, notAfterSec: null, kind: 'not_never' };
    }
    if (inner.status === 'WINDOW') {
      // not(now < T) => now >= T
      if (inner.notBeforeSec === null && inner.notAfterSec !== null) {
        return {
          status: 'WINDOW',
          notBeforeSec: inner.notAfterSec,
          notAfterSec: null,
          kind: `not.${inner.kind}`,
        };
      }
      // not(now >= T) => now < T
      if (inner.notBeforeSec !== null && inner.notAfterSec === null) {
        return {
          status: 'WINDOW',
          notBeforeSec: null,
          notAfterSec: inner.notBeforeSec,
          kind: `not.${inner.kind}`,
        };
      }
      // Negating a bounded interval yields a disjoint union, mark UNKNOWN rather than guessing
      return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'not_disjoint' };
    }
    return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'not_unknown' };
  }

  if (Array.isArray(predicate.and)) {
    if (predicate.and.length === 0) {
      return { status: 'ALWAYS', notBeforeSec: null, notAfterSec: null, kind: 'and_empty' };
    }
    let notBefore = null;
    let notAfter = null;
    for (const child of predicate.and) {
      const res = evaluatePredicate(child, opts, depth + 1);
      if (res.status === 'UNKNOWN') {
        return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'and_unknown' };
      }
      if (res.status === 'NEVER') {
        return { status: 'NEVER', notBeforeSec: null, notAfterSec: null, kind: 'and_never' };
      }
      if (res.status === 'WINDOW') {
        if (res.notBeforeSec !== null) {
          notBefore = notBefore === null ? res.notBeforeSec : Math.max(notBefore, res.notBeforeSec);
        }
        if (res.notAfterSec !== null) {
          notAfter = notAfter === null ? res.notAfterSec : Math.min(notAfter, res.notAfterSec);
        }
      }
    }
    if (notBefore !== null && notAfter !== null && notBefore >= notAfter) {
      return { status: 'NEVER', notBeforeSec: null, notAfterSec: null, kind: 'and_empty_window' };
    }
    if (notBefore === null && notAfter === null) {
      return { status: 'ALWAYS', notBeforeSec: null, notAfterSec: null, kind: 'and_always' };
    }
    return { status: 'WINDOW', notBeforeSec: notBefore, notAfterSec: notAfter, kind: 'and' };
  }

  if (Array.isArray(predicate.or)) {
    if (predicate.or.length === 0) {
      return { status: 'NEVER', notBeforeSec: null, notAfterSec: null, kind: 'or_empty' };
    }
    const evaluated = predicate.or.map((c) => evaluatePredicate(c, opts, depth + 1));
    if (evaluated.some((r) => r.status === 'ALWAYS')) {
      return { status: 'ALWAYS', notBeforeSec: null, notAfterSec: null, kind: 'or_always' };
    }
    if (evaluated.every((r) => r.status === 'NEVER')) {
      return { status: 'NEVER', notBeforeSec: null, notAfterSec: null, kind: 'or_never' };
    }
    if (evaluated.some((r) => r.status === 'UNKNOWN')) {
      return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'or_unknown' };
    }
    const windows = evaluated.filter((r) => r.status === 'WINDOW');
    // Earliest unlock across branches if all branches are open-ended lower bounds
    if (windows.every((w) => w.notBeforeSec !== null && w.notAfterSec === null)) {
      const earliest = Math.min(...windows.map((w) => w.notBeforeSec));
      return { status: 'WINDOW', notBeforeSec: earliest, notAfterSec: null, kind: 'or' };
    }
    // Any branch with no lower bound (claimable immediately until notAfter)
    const immediate = windows.filter((w) => w.notBeforeSec === null && w.notAfterSec !== null);
    if (immediate.length > 0 && immediate.length === windows.length) {
      const latest = Math.max(...immediate.map((w) => w.notAfterSec));
      return { status: 'WINDOW', notBeforeSec: null, notAfterSec: latest, kind: 'or' };
    }
    return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'or_mixed' };
  }

  return { status: 'UNKNOWN', notBeforeSec: null, notAfterSec: null, kind: 'unsupported' };
}

/**
 * Parses a full Horizon claimable_balance record for a target claimant public key.
 */
export function parseClaimableBalanceForAccount(record, publicKey, nowMs = Date.now()) {
  const nowSec = Math.floor(nowMs / 1000);
  const amount = Number.parseFloat(record?.amount ?? '0') || 0;
  const asset = record?.asset === 'native' ? 'Pi' : String(record?.asset || 'Pi');
  const claimants = Array.isArray(record?.claimants) ? record.claimants : [];
  const matching = claimants.find((c) => c?.destination === publicKey);

  if (!matching) {
    return {
      id: String(record?.id || ''),
      amount,
      asset,
      state: 'UNKNOWN',
      predicateKind: 'claimant_not_found',
      unlockAtIso: null,
      unlockAtEpoch: null,
      expiresAtIso: null,
      secondsUntilUnlock: null,
    };
  }

  const createdAtSec = record?.last_modified_time ? Math.floor(Date.parse(record.last_modified_time) / 1000) : null;
  const evalResult = evaluatePredicate(matching.predicate, { createdAtSec });

  if (evalResult.status === 'ALWAYS') {
    return {
      id: String(record?.id || ''),
      amount,
      asset,
      state: 'CLAIMABLE_NOW',
      predicateKind: evalResult.kind,
      unlockAtIso: null,
      unlockAtEpoch: null,
      expiresAtIso: null,
      secondsUntilUnlock: 0,
    };
  }

  if (evalResult.status === 'NEVER') {
    return {
      id: String(record?.id || ''),
      amount,
      asset,
      state: 'UNCLAIMABLE',
      predicateKind: evalResult.kind,
      unlockAtIso: null,
      unlockAtEpoch: null,
      expiresAtIso: null,
      secondsUntilUnlock: null,
    };
  }

  if (evalResult.status === 'WINDOW') {
    const { notBeforeSec, notAfterSec } = evalResult;
    if (notAfterSec !== null && nowSec >= notAfterSec) {
      return {
        id: String(record?.id || ''),
        amount,
        asset,
        state: 'EXPIRED',
        predicateKind: evalResult.kind,
        unlockAtIso: notBeforeSec ? new Date(notBeforeSec * 1000).toISOString() : null,
        unlockAtEpoch: notBeforeSec,
        expiresAtIso: new Date(notAfterSec * 1000).toISOString(),
        secondsUntilUnlock: null,
      };
    }

    if (notBeforeSec !== null && nowSec < notBeforeSec) {
      return {
        id: String(record?.id || ''),
        amount,
        asset,
        state: 'LOCKED',
        predicateKind: evalResult.kind,
        unlockAtIso: new Date(notBeforeSec * 1000).toISOString(),
        unlockAtEpoch: notBeforeSec,
        expiresAtIso: notAfterSec ? new Date(notAfterSec * 1000).toISOString() : null,
        secondsUntilUnlock: notBeforeSec - nowSec,
      };
    }

    return {
      id: String(record?.id || ''),
      amount,
      asset,
      state: 'CLAIMABLE_NOW',
      predicateKind: evalResult.kind,
      unlockAtIso: notBeforeSec ? new Date(notBeforeSec * 1000).toISOString() : null,
      unlockAtEpoch: notBeforeSec,
      expiresAtIso: notAfterSec ? new Date(notAfterSec * 1000).toISOString() : null,
      secondsUntilUnlock: 0,
    };
  }

  return {
    id: String(record?.id || ''),
    amount,
    asset,
    state: 'UNKNOWN',
    predicateKind: evalResult.kind,
    unlockAtIso: null,
    unlockAtEpoch: null,
    expiresAtIso: null,
    secondsUntilUnlock: null,
  };
}
