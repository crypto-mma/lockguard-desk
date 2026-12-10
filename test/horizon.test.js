import test from 'node:test';
import assert from 'node:assert/strict';
import { HorizonClient } from '../src/core/horizon.js';

test('HorizonClient transitions to DEGRADED(Horizon) on 429/5xx and auto-recovers on 200', async () => {
  let step = 0;
  const mockFetch = async () => {
    step += 1;
    if (step === 1) {
      return {
        ok: false,
        status: 429,
        headers: new Headers({ 'retry-after': '1' }),
        json: async () => ({ title: 'Rate Limit Exceeded' }),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'x-ratelimit-limit': '101', 'x-ratelimit-remaining': '98', 'latest-ledger': '30197547' }),
      json: async () => ({ id: 'ok' }),
    };
  };

  const client = new HorizonClient({ fetchImpl: mockFetch, pollIntervalSec: 10 });
  await assert.rejects(() => client.fetchJson('/accounts/test'), /429/);

  const degraded = client.getHealth();
  assert.equal(degraded.status, 'DEGRADED(Horizon)');
  assert.equal(degraded.degraded, true);
  assert.ok(degraded.lastCheckedAt);

  // Backoff blocks immediate retry unless bypassed
  await assert.rejects(() => client.fetchJson('/accounts/test'), /backoff active/);

  // Auto-recovery once healthy
  await client.fetchJson('/accounts/test', { bypassBackoff: true });
  const healthy = client.getHealth();
  assert.equal(healthy.status, 'OK');
  assert.equal(healthy.degraded, false);
  assert.equal(healthy.rateLimitLimit, 101);
  assert.equal(healthy.latestLedger, 30197547);
});
