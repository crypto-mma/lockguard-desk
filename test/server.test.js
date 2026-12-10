import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { encodeStrKey } from '../src/core/guard.js';
import { createAppServer } from '../src/server.js';
import { SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';

function createMockHorizonFetch() {
  return async (url) => {
    const u = String(url);
    if (u.includes('/claimable_balances')) {
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'x-ratelimit-limit': '101', 'x-ratelimit-remaining': '99' }),
        json: async () => ({
          _embedded: {
            records: [
              {
                id: 'cb-mock-1',
                amount: '125.0000000',
                asset: 'native',
                claimants: [
                  {
                    destination: SAMPLE_MAINNET_PUBLIC_KEY,
                    predicate: {
                      not: {
                        abs_before_epoch: String(Math.floor(Date.now() / 1000) + 12 * 3600),
                      },
                    },
                  },
                ],
              },
            ],
          },
        }),
      };
    }
    if (u.includes('/payments')) {
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'x-ratelimit-limit': '101', 'x-ratelimit-remaining': '98' }),
        json: async () => ({
          _embedded: { records: [] },
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'x-ratelimit-limit': '101', 'x-ratelimit-remaining': '100' }),
      json: async () => ({
        id: SAMPLE_MAINNET_PUBLIC_KEY,
        balances: [{ asset_type: 'native', balance: '1141.5450260' }],
      }),
    };
  };
}

test('HTTP API enforces zero-secret guard, preview SSRF block, live watch, replay, tamper, and legal routes', async () => {
  const config = loadConfig({
    PREVIEW_MODE: 'read-only-stateless',
    PORT: '0',
    POLL_INTERVAL_SEC: '10',
  });
  const { server, engine } = createAppServer(config, { fetchImpl: createMockHorizonFetch() });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Healthz + SoloHost frame-ancestors CSP
    const healthRes = await fetch(`${base}/healthz`);
    assert.equal(healthRes.status, 200);
    const csp = healthRes.headers.get('content-security-policy');
    assert.ok(csp.includes("frame-ancestors 'self' http://127.0.0.1:* http://localhost:*"));
    assert.equal(healthRes.headers.get('x-frame-options'), null);

    // 2. Legal routes
    const privacyRes = await fetch(`${base}/privacy`);
    assert.equal(privacyRes.status, 200);
    const termsRes = await fetch(`${base}/terms`);
    assert.equal(termsRes.status, 200);

    // 3. Server-side defense-in-depth blocks S... secret key and 24-word mnemonic
    const sKey = encodeStrKey(18 << 3, new Uint8Array(32).fill(9));
    const secretRes = await fetch(`${base}/api/watch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicKey: sKey }),
    });
    assert.equal(secretRes.status, 400);
    const secretBody = await secretRes.json();
    assert.equal(secretBody.blockedSecret, true);

    // 4. Preview SSRF blocks 127.0.0.1:31400
    const ssrfRes = await fetch(`${base}/api/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeTarget: '127.0.0.1:31400' }),
    });
    assert.equal(ssrfRes.status, 200);
    const ssrfBody = await ssrfRes.json();
    assert.equal(ssrfBody.probe.status, 'BLOCKED');
    assert.equal(ssrfBody.probe.code, 'SSRF_BLOCKED');

    // 5. Watch valid G... public key seals LIVE_MAINNET receipts
    const watchRes = await fetch(`${base}/api/watch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicKey: SAMPLE_MAINNET_PUBLIC_KEY }),
    });
    assert.equal(watchRes.status, 200);
    const watchBody = await watchRes.json();
    assert.equal(watchBody.mode, 'LIVE_MAINNET');
    assert.equal(watchBody.verification.ok, true);
    assert.ok(watchBody.receipts.length >= 2);
    assert.ok(watchBody.receipts.every((r) => r.sourceMode === 'LIVE_MAINNET'));

    // 6. Fault Replay runs isolated SIMULATED_REPLAY ledger + tamper catches exact seq
    const replayRes = await fetch(`${base}/api/replay/run`, { method: 'POST', body: '{}' });
    assert.equal(replayRes.status, 200);
    const replayBody = await replayRes.json();
    assert.equal(replayBody.mode, 'SIMULATED_REPLAY');
    assert.equal(replayBody.verification.ok, true);
    assert.ok(replayBody.receipts.every((r) => r.sourceMode === 'SIMULATED_REPLAY'));

    const tamperRes = await fetch(`${base}/api/replay/tamper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seq: 3 }),
    });
    assert.equal(tamperRes.status, 200);
    const tamperBody = await tamperRes.json();
    assert.equal(tamperBody.verification.ok, false);
    assert.equal(tamperBody.verification.message, 'CHAIN TAMPERED @ seq #3');

    // Live ledger remains completely untouched and verified!
    const liveVerifyRes = await fetch(`${base}/api/ledger/verify?mode=LIVE_MAINNET`);
    const liveVerifyBody = await liveVerifyRes.json();
    assert.equal(liveVerifyBody.verification.ok, true);

    // CSV export
    const csvRes = await fetch(`${base}/api/ledger/export?format=csv&mode=LIVE_MAINNET`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('LIVE_MAINNET'));
  } finally {
    engine.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});
