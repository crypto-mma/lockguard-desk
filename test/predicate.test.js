import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePredicate, parseClaimableBalanceForAccount } from '../src/core/predicate.js';
import { SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';

test('parses unconditional predicate as CLAIMABLE_NOW', () => {
  const rec = {
    id: 'cb-1',
    amount: '10.0000000',
    asset: 'native',
    claimants: [{ destination: SAMPLE_MAINNET_PUBLIC_KEY, predicate: { unconditional: true } }],
  };
  const parsed = parseClaimableBalanceForAccount(rec, SAMPLE_MAINNET_PUBLIC_KEY, 1796900000 * 1000);
  assert.equal(parsed.state, 'CLAIMABLE_NOW');
  assert.equal(parsed.asset, 'Pi');
  assert.equal(parsed.amount, 10);
});

test('parses standard Pi lockup not.abs_before as LOCKED before epoch and CLAIMABLE_NOW after', () => {
  const unlockEpoch = 1797186376;
  const rec = {
    id: 'cb-2',
    amount: '90.0000000',
    asset: 'native',
    claimants: [
      {
        destination: SAMPLE_MAINNET_PUBLIC_KEY,
        predicate: { not: { abs_before: '2026-12-13T18:26:16Z', abs_before_epoch: String(unlockEpoch) } },
      },
    ],
  };

  const before = parseClaimableBalanceForAccount(rec, SAMPLE_MAINNET_PUBLIC_KEY, (unlockEpoch - 3600) * 1000);
  assert.equal(before.state, 'LOCKED');
  assert.equal(before.secondsUntilUnlock, 3600);
  assert.equal(before.predicateKind, 'not.abs_before');

  const after = parseClaimableBalanceForAccount(rec, SAMPLE_MAINNET_PUBLIC_KEY, (unlockEpoch + 10) * 1000);
  assert.equal(after.state, 'CLAIMABLE_NOW');
  assert.equal(after.secondsUntilUnlock, 0);
});

test('parses nested AND / OR / rel_before predicates accurately', () => {
  const andPred = {
    and: [
      { not: { abs_before_epoch: '2000' } },
      { abs_before_epoch: '5000' },
    ],
  };
  const andRes = evaluatePredicate(andPred);
  assert.equal(andRes.status, 'WINDOW');
  assert.equal(andRes.notBeforeSec, 2000);
  assert.equal(andRes.notAfterSec, 5000);

  const orPred = {
    or: [
      { not: { abs_before_epoch: '3000' } },
      { not: { abs_before_epoch: '2500' } },
    ],
  };
  const orRes = evaluatePredicate(orPred);
  assert.equal(orRes.status, 'WINDOW');
  assert.equal(orRes.notBeforeSec, 2500);

  const relRes = evaluatePredicate({ not: { rel_before: '600' } }, { createdAtSec: 1000 });
  assert.equal(relRes.status, 'WINDOW');
  assert.equal(relRes.notBeforeSec, 1600);
});

test('marks unsupported or ambiguous predicates safely as UNKNOWN (never guesses)', () => {
  const unknown = evaluatePredicate({ custom_future_op: true });
  assert.equal(unknown.status, 'UNKNOWN');

  const noOriginRel = evaluatePredicate({ rel_before: '300' });
  assert.equal(noOriginRel.status, 'UNKNOWN');

  const disjointNeg = evaluatePredicate({
    not: {
      and: [
        { not: { abs_before_epoch: '1000' } },
        { abs_before_epoch: '2000' },
      ],
    },
  });
  assert.equal(disjointNeg.status, 'UNKNOWN');
});
