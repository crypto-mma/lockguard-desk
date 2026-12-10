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

  // Unauthorized: 900 / (100 + 900) = 90% >= 85%
  const alertRes = evaluateSweeperRule(baseSnap, { sweeperThresholdPct: 85, allowedRecipients: [allowedDest] });
  assert.equal(alertRes.status, 'ALERT');
  assert.equal(alertRes.anomalyCount, 1);
  assert.equal(alertRes.maxOutflowRatioPct, 90);
  assert.equal(alertRes.events.length, 1);

  // If destination is allowlisted: 0 anomalies
  const safeRes = evaluateSweeperRule(baseSnap, { sweeperThresholdPct: 85, allowedRecipients: [attackerDest] });
  assert.equal(safeRes.status, 'PROTECTED');
  assert.equal(safeRes.anomalyCount, 0);
  assert.equal(safeRes.events.length, 0);
});

test('NodeHealthTracker emits NODE_DOWN once and NODE_RECOVERED with downtimeDurationSec on recovery', () => {
  const tracker = new NodeHealthTracker();
  const t0 = 1796900000000;

  const ev1 = tracker.evaluate({ status: 'UNREACHABLE', host: 'node.example.com', port: 31400, code: 'TIMEOUT' }, { nowMs: t0 });
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].eventType, 'NODE_DOWN');

  // Consecutive failure should not duplicate NODE_DOWN
  const ev2 = tracker.evaluate({ status: 'UNREACHABLE', host: 'node.example.com', port: 31400, code: 'TIMEOUT' }, { nowMs: t0 + 30000 });
  assert.equal(ev2.length, 0);

  // Recovery after 95 seconds
  const ev3 = tracker.evaluate({ status: 'REACHABLE', host: 'node.example.com', port: 31400, latencyMs: 31 }, { nowMs: t0 + 95000 });
  assert.equal(ev3.length, 1);
  assert.equal(ev3[0].eventType, 'NODE_RECOVERED');
  assert.equal(ev3[0].metadata.downtimeDurationSec, 95);
});
