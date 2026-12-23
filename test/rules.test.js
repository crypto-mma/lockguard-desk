import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLockupRules, evaluateSweeperRule, NodeHealthTracker } from '../src/core/rules.js';
import { SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';

test('evaluateLockupRules emits LOCKUP_WARNING with H-1 / T-Nh / D-7 tiers', () => {
  const snapshot = {
    sourceMode: 'LIVE_MAINNET',
    publicKey: SAMPLE_MAINNET_PUBLIC_KEY,
    fetchedAt: '2026-12-10T16:00:00.000Z',
    explorerAccountUrl: 'https://blockexplorer.minepi.com/mainnet/account/test',
    claimableBalances: [
      { id: 'cb-h1', amount: 100, asset: 'Pi', state: 'LOCKED', predicateKind: 'not.abs_before', unlockAtIso: '2026-12-10T16:45:00.000Z', unlockAtEpoch: 1796921100, secondsUntilUnlock: 2700 },
      { id: 'cb-t18', amount: 450, asset: 'Pi', state: 'LOCKED', predicateKind: 'not.abs_before', unlockAtIso: '2026-12-11T10:00:00.000Z', unlockAtEpoch: 1796983200, secondsUntilUnlock: 18 * 3600 },
      { id: 'cb-d5', amount: 90, asset: 'Pi', state: 'LOCKED', predicateKind: 'not.abs_before', unlockAtIso: '2026-12-15T16:00:00.000Z', unlockAtEpoch: 1797350400, secondsUntilUnlock: 5 * 86400 },
      { id: 'cb-far', amount: 700, asset: 'Pi', state: 'LOCKED', predicateKind: 'not.abs_before', unlockAtIso: '2029-03-06T11:00:00.000Z', unlockAtEpoch: 1867490000, secondsUntilUnlock: 800 * 86400 },
    ],
  };

  const events = evaluateLockupRules(snapshot, { lockupWarnHours: 24 });
  assert.equal(events.length, 3);
  assert.equal(events[0].severity, 'ALERT');
  assert.equal(events[0].metadata.tier, 'H-1');
  assert.equal(events[1].severity, 'WARN');
  assert.equal(events[2].severity, 'INFO');
  assert.equal(events[2].metadata.tier, 'D-7');
  // A resent message can arrive late, so it has to name the unlock time and not only the time left
  assert.equal(events[0].summary, 'Claimable balance 100.00 Pi unlocks at 2026-12-10 16:45 UTC (in 0h 45m when checked, H-1)');
});

test('evaluateSweeperRule triggers on >=85% outflow to non-allowlisted address and ignores allowlisted', () => {
  const allowedDest = 'GAZMNERCV4DTWOWARA6QXPPP4U7PZCISSLM4VDMZHRGPDWYCYKSBJ46V';
  const attackerDest = 'GDQOE23CFSUMSVQK4Y5JHPPYK73VYCNHZHA7ENKCV37P6SUEO6XQBKPP';

  const baseSnap = {
    sourceMode: 'SIMULATED_REPLAY',
    publicKey: SAMPLE_MAINNET_PUBLIC_KEY,
    fetchedAt: '2026-12-10T16:10:00.000Z',
    availableBalance: 100,
    payments: [
      { id: 'p1', createdAt: '2026-12-10T16:09:00.000Z', direction: 'OUT', amount: 900, to: attackerDest, transactionHash: 'tx1' },
    ],
  };

  const alertRes = evaluateSweeperRule(baseSnap, { sweeperThresholdPct: 85, allowedRecipients: [allowedDest] });
  assert.equal(alertRes.status, 'ALERT');
  assert.equal(alertRes.anomalyCount, 1);
  assert.equal(alertRes.maxOutflowRatioPct, 90);
  assert.equal(alertRes.events.length, 1);
  assert.deepEqual(alertRes.peakWindow.paymentIds, ['p1']);

  const safeRes = evaluateSweeperRule(baseSnap, { sweeperThresholdPct: 85, allowedRecipients: [attackerDest] });
  assert.equal(safeRes.status, 'PROTECTED');
  assert.equal(safeRes.anomalyCount, 0);
  assert.equal(safeRes.events.length, 0);
});

test('evaluateSweeperRule sliding 60m window catches historical >=85% burst followed hours later by a tiny benign payment', () => {
  const attackerDest = 'GDQOE23CFSUMSVQK4Y5JHPPYK73VYCNHZHA7ENKCV37P6SUEO6XQBKPP';
  const benignDest = 'GAZMNERCV4DTWOWARA6QXPPP4U7PZCISSLM4VDMZHRGPDWYCYKSBJ46V';

  // At 10:00..10:25: two rapid attacker drains totaling 900 Pi (out of 1000 Pi pre-window balance = 90%)
  // At 16:00 (nearly 6 hours later): tiny 1 Pi benign outgoing payment leaves 99 Pi available
  const snap = {
    sourceMode: 'LIVE_MAINNET',
    publicKey: SAMPLE_MAINNET_PUBLIC_KEY,
    fetchedAt: '2026-12-10T16:10:00.000Z',
    availableBalance: 99,
    payments: [
      { id: 'p-benign-late', createdAt: '2026-12-10T16:00:00.000Z', direction: 'OUT', amount: 1, to: benignDest, transactionHash: 'tx-late' },
      { id: 'p-burst-2', createdAt: '2026-12-10T10:25:00.000Z', direction: 'OUT', amount: 400, to: attackerDest, transactionHash: 'tx-b2' },
      { id: 'p-burst-1', createdAt: '2026-12-10T10:05:00.000Z', direction: 'OUT', amount: 500, to: attackerDest, transactionHash: 'tx-b1' },
    ],
  };

  const res = evaluateSweeperRule(snap, { sweeperThresholdPct: 85, allowedRecipients: [] });
  assert.equal(res.status, 'ALERT');
  assert.equal(res.anomalyCount, 1);
  assert.equal(res.maxOutflowRatioPct, 90);
  assert.equal(res.peakWindow.outflowTotalPi, 900);
  assert.equal(res.peakWindow.windowStart, '2026-12-10T10:05:00.000Z');
  assert.equal(res.peakWindow.windowEnd, '2026-12-10T10:25:00.000Z');
  assert.deepEqual(res.peakWindow.paymentIds, ['p-burst-1', 'p-burst-2']);
});

test('evaluateSweeperRule does not false-alert on small spread-out outgoing payments', () => {
  const dest = 'GDQOE23CFSUMSVQK4Y5JHPPYK73VYCNHZHA7ENKCV37P6SUEO6XQBKPP';
  const snap = {
    sourceMode: 'LIVE_MAINNET',
    publicKey: SAMPLE_MAINNET_PUBLIC_KEY,
    fetchedAt: '2026-12-10T18:00:00.000Z',
    availableBalance: 1000,
    payments: [
      { id: 'p1', createdAt: '2026-12-10T10:00:00.000Z', direction: 'OUT', amount: 10, to: dest, transactionHash: 'tx1' },
      { id: 'p2', createdAt: '2026-12-10T13:00:00.000Z', direction: 'OUT', amount: 15, to: dest, transactionHash: 'tx2' },
      { id: 'p3', createdAt: '2026-12-10T17:00:00.000Z', direction: 'OUT', amount: 20, to: dest, transactionHash: 'tx3' },
    ],
  };

  const res = evaluateSweeperRule(snap, { sweeperThresholdPct: 85, allowedRecipients: [] });
  assert.equal(res.status, 'PROTECTED');
  assert.equal(res.anomalyCount, 0);
  assert.ok(res.maxOutflowRatioPct < 5);
  assert.ok(res.peakWindow);
  assert.ok(res.peakWindow.preBalancePi > 1000);
  assert.equal(res.peakWindow.txCount, 1);
  assert.deepEqual(res.peakWindow.recipients, [dest]);
});

test('NodeHealthTracker emits NODE_DOWN once and NODE_RECOVERED with downtimeDurationSec on recovery', () => {
  const tracker = new NodeHealthTracker();
  const t0 = 1796900000000;

  const ev1 = tracker.evaluate({ status: 'UNREACHABLE', host: 'node.example.com', port: 31400, code: 'TIMEOUT' }, { nowMs: t0 });
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].eventType, 'NODE_DOWN');

  const ev2 = tracker.evaluate({ status: 'UNREACHABLE', host: 'node.example.com', port: 31400, code: 'TIMEOUT' }, { nowMs: t0 + 30000 });
  assert.equal(ev2.length, 0);

  const ev3 = tracker.evaluate({ status: 'REACHABLE', host: 'node.example.com', port: 31400, latencyMs: 31 }, { nowMs: t0 + 95000 });
  assert.equal(ev3.length, 1);
  assert.equal(ev3[0].eventType, 'NODE_RECOVERED');
  assert.equal(ev3[0].metadata.downtimeDurationSec, 95);
});

// Horizon returns payments newest first, so payments that share one createdAt arrive highest id first.
function sameSecondPayments(count, amount, createdAt = '2026-12-23T00:00:00.000Z') {
  return Array.from({ length: count }, (_, i) => ({
    id: String(9000 + count - i),
    direction: 'OUT',
    amount,
    createdAt,
    to: 'GDQOE23CFSUMSVQK4Y5JHPPYK73VYCNHZHA7ENKCV37P6SUEO6XQBKPP',
  }));
}

for (const [count, amount] of [[2, 500], [10, 100]]) {
  test(`evaluateSweeperRule alerts when 1,000 Pi leaves as ${count} x ${amount} Pi in the same second (newest first)`, () => {
    const res = evaluateSweeperRule({
      publicKey: SAMPLE_MAINNET_PUBLIC_KEY,
      availableBalance: 0,
      payments: sameSecondPayments(count, amount),
    });
    assert.equal(res.status, 'ALERT');
    assert.equal(res.maxOutflowRatioPct, 100);
    assert.equal(res.peakWindow.outflowTotalPi, 1000);
    assert.equal(res.peakWindow.preBalancePi, 1000);
  });
}

test('evaluateSweeperRule reports a new drain even when an older, larger drain is still in the history', () => {
  const to = 'GDQOE23CFSUMSVQK4Y5JHPPYK73VYCNHZHA7ENKCV37P6SUEO6XQBKPP';
  const older = { id: '100', direction: 'OUT', amount: 9000000, createdAt: '2026-06-01T00:00:00.000Z', to };
  const newer = { id: '200', direction: 'OUT', amount: 950, createdAt: '2026-12-23T00:00:00.000Z', to };
  const before = evaluateSweeperRule({ publicKey: SAMPLE_MAINNET_PUBLIC_KEY, availableBalance: 1000, payments: [older] });
  const after = evaluateSweeperRule({ publicKey: SAMPLE_MAINNET_PUBLIC_KEY, availableBalance: 50, payments: [newer, older] });

  assert.equal(before.status, 'ALERT');
  assert.equal(after.status, 'ALERT');
  assert.equal(after.peakWindow.windowEnd, newer.createdAt);
  assert.equal(after.maxOutflowRatioPct, 95);
  assert.notEqual(after.events[0].eventHash, before.events[0].eventHash);
});
