import test from 'node:test';
import assert from 'node:assert/strict';

import {
  aggregateCensusAccounts,
  classifyOutflowRatioBucket,
  classifyUnlockHorizon,
  shortKey,
} from '../scripts/census-mainnet.mjs';
import { computePercentile, parseSoakArgs } from '../scripts/soak-24h.mjs';

test('census helpers classify unlock horizons, outflow buckets, and aggregate metrics accurately', () => {
  assert.equal(classifyUnlockHorizon(3600), '<=24h');
  assert.equal(classifyUnlockHorizon(3 * 86400), '1-7d');
  assert.equal(classifyUnlockHorizon(14 * 86400), '7-30d');
  assert.equal(classifyUnlockHorizon(120 * 86400), '30-365d');
  assert.equal(classifyUnlockHorizon(400 * 86400), '>365d');
  assert.equal(classifyUnlockHorizon(0), null);

  assert.equal(classifyOutflowRatioBucket(0), '0%');
  assert.equal(classifyOutflowRatioBucket(12.5), '0-25%');
  assert.equal(classifyOutflowRatioBucket(30), '25-50%');
  assert.equal(classifyOutflowRatioBucket(70), '50-85%');
  assert.equal(classifyOutflowRatioBucket(85), '>=85%');

  assert.equal(shortKey('GBKIF7SEHC5H2GQ4I3HMAN3L4X3WJA6ONPTSM3LXFQWDWWQTCFKNCGNG'), 'GBKIF7...CGNG');

  const agg = aggregateCensusAccounts([
    {
      claimableBalancesCount: 3,
      predicateStates: { LOCKED: 2, CLAIMABLE_NOW: 1 },
      predicateKinds: { 'not.abs_before': 2, unconditional: 1 },
      unlockHorizons: { '30-365d': 1, '>365d': 1 },
      outgoingPayments7d: 10,
      maxOutflowRatioPct: 12.5,
      lockguardAlert: false,
      anomalyCount: 0,
    },
    {
      claimableBalancesCount: 1,
      predicateStates: { LOCKED: 1 },
      predicateKinds: { 'not.abs_before': 1 },
      unlockHorizons: { '1-7d': 1 },
      outgoingPayments7d: 10,
      maxOutflowRatioPct: 92.0,
      lockguardAlert: true,
      anomalyCount: 1,
    },
  ]);

  assert.equal(agg.claimableLockups.totalClaimableBalancesInspected, 4);
  assert.equal(agg.claimableLockups.parseCompletenessPct, 100);
  assert.equal(agg.claimableLockups.states.LOCKED, 3);
  assert.equal(agg.claimableLockups.states.CLAIMABLE_NOW, 1);
  assert.equal(agg.sweeperAudit.totalOutgoingPayments7d, 20);
  assert.equal(agg.sweeperAudit.naiveBaselineAlerts, 20);
  assert.equal(agg.sweeperAudit.lockguardSweeperAlerts, 1);
  assert.equal(agg.sweeperAudit.alertNoiseReductionPct, 95);
});

test('soak runner argument parser and percentile helper enforce bounds', () => {
  const parsed = parseSoakArgs([
    '--duration-sec', '300',
    '--interval-sec', '30',
    '--checkpoint-sec', '60',
    '--output', './data/test.json',
    '--data-dir', './data/test-db',
  ]);
  assert.equal(parsed.durationSec, 300);
  assert.equal(parsed.intervalSec, 30);
  assert.equal(parsed.checkpointSec, 60);
  assert.equal(parsed.output, './data/test.json');
  assert.equal(parsed.dataDir, './data/test-db');

  // Minimum interval floor is 10s
  const floored = parseSoakArgs(['--interval-sec', '2']);
  assert.equal(floored.intervalSec, 10);

  assert.equal(computePercentile([10, 20, 30, 40, 50], 50), 30);
  assert.equal(computePercentile([10, 20, 30, 40, 50], 95), 50);
  assert.equal(computePercentile([], 50), 0);
});
