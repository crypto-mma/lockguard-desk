import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';
import { encodeStrKey } from '../src/core/guard.js';
import { createAppServer } from '../src/server.js';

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

function extractCookiePair(res) {
  const raw = res.headers.get('set-cookie');
  if (!raw) return '';
  return raw.split(';')[0].trim();
}

test('HTTP API in preview mode enforces strict CSP, IPv6 SSRF block, zero-secret guard, and visitor session isolation', async () => {
  const config = loadConfig({
    PREVIEW_MODE: 'read-only-stateless',
    PORT: '0',
    POLL_INTERVAL_SEC: '10',
  });
  const { server, stop } = createAppServer(config, { fetchImpl: createMockHorizonFetch() });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Preview mode CSP enforces frame-ancestors 'self'
    const healthRes = await fetch(`${base}/healthz`);
    assert.equal(healthRes.status, 200);
    const csp = healthRes.headers.get('content-security-policy');
    assert.ok(csp.includes("frame-ancestors 'self'"), `Expected preview CSP frame-ancestors 'self', got: ${csp}`);
    assert.equal(healthRes.headers.get('x-frame-options'), null);

    // 2. Legal routes
    assert.equal((await fetch(`${base}/privacy`)).status, 200);
    assert.equal((await fetch(`${base}/terms`)).status, 200);

    // 3. Client A gets isolated session cookie & initial READY_SSRF_GUARDED node state
    const initA = await fetch(`${base}/api/state`);
    assert.equal(initA.status, 200);
    const cookieA = extractCookiePair(initA);
    assert.ok(cookieA.startsWith('lg_preview_sid='), 'Expected lg_preview_sid cookie');
    const setCookieRaw = initA.headers.get('set-cookie');
    assert.ok(setCookieRaw.includes('HttpOnly') && setCookieRaw.includes('SameSite=Lax'));
    const stateA0 = await initA.json();
    assert.equal(stateA0.nodeProbe.status, 'READY_SSRF_GUARDED');
    assert.equal(stateA0.receipts.length, 0);
    assert.equal(stateA0.runtime.sweeperWindowMinutes, 60);
    assert.equal(stateA0.runtime.webhookConfigured, false);

    // 4. Server-side defense-in-depth blocks S... secret key in /api/watch AND /api/probe
    const sKey = encodeStrKey(18 << 3, new Uint8Array(32).fill(9));
    const secretWatchRes = await fetch(`${base}/api/watch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ publicKey: sKey }),
    });
    assert.equal(secretWatchRes.status, 400);
    assert.equal((await secretWatchRes.json()).blockedSecret, true);

    const secretProbeRes = await fetch(`${base}/api/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ nodeTarget: sKey }),
    });
    assert.equal(secretProbeRes.status, 400);
    assert.equal((await secretProbeRes.json()).blockedSecret, true);

    // 5. Preview SSRF blocks IPv4 loopback & IPv6 hex IPv4-mapped forms
    for (const target of ['127.0.0.1:31400', '[::ffff:7f00:1]:31400', '0:0:0:0:0:0:0:1', '::ffff:a9fe:a9fe']) {
      const ssrfRes = await fetch(`${base}/api/probe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ nodeTarget: target }),
      });
      assert.equal(ssrfRes.status, 200);
      const ssrfBody = await ssrfRes.json();
      assert.equal(ssrfBody.probe.status, 'BLOCKED', `Expected ${target} blocked`);
      assert.equal(ssrfBody.probe.code, 'SSRF_BLOCKED');
    }

    // 6. Client A watches valid G... key, runs Fault Replay, and triggers 1-Byte Tamper
    const watchA = await fetch(`${base}/api/watch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ publicKey: SAMPLE_MAINNET_PUBLIC_KEY }),
    });
    assert.equal(watchA.status, 200);
    const watchBodyA = await watchA.json();
    assert.equal(watchBodyA.mode, 'LIVE_MAINNET');
    assert.ok(watchBodyA.receipts.length >= 2);
    assert.equal(typeof watchBodyA.receipts[0].payloadJson, 'string');
    assert.ok(watchBodyA.receipts[0].payloadJson.includes('LIVE_MAINNET'));

    const replayA = await fetch(`${base}/api/replay/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: '{}',
    });
    assert.equal(replayA.status, 200);

    const tamperA = await fetch(`${base}/api/replay/tamper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ seq: 3 }),
    });
    assert.equal(tamperA.status, 200);
    const tamperBodyA = await tamperA.json();
    assert.equal(tamperBodyA.verification.ok, false);
    assert.equal(tamperBodyA.verification.message, 'CHAIN TAMPERED @ seq #3');

    // 7. Independent Client B (no cookie) MUST see clean empty state (ZERO leak from Client A!)
    const initB = await fetch(`${base}/api/state`);
    assert.equal(initB.status, 200);
    const cookieB = extractCookiePair(initB);
    assert.ok(cookieB.startsWith('lg_preview_sid='));
    assert.notEqual(cookieB, cookieA);

    const stateB = await initB.json();
    assert.equal(stateB.mode, 'LIVE_MAINNET');
    assert.equal(stateB.snapshot, null, 'Client B must NOT see Client A public key or snapshot');
    assert.equal(stateB.receipts.length, 0, 'Client B must NOT see Client A receipts');
    assert.equal(stateB.verification.ok, true, 'Client B must NOT see Client A tamper state');
    assert.equal(stateB.counts.liveReceipts, 0);
    assert.equal(stateB.counts.replayReceipts, 0);

    const verifyB = await fetch(`${base}/api/ledger/verify`, { headers: { Cookie: cookieB } });
    const verifyBodyB = await verifyB.json();
    assert.equal(verifyBodyB.verification.ok, true);
    assert.equal(verifyBodyB.verification.count, 0);

    // Client A's live ledger remains verified and CSV export works for Client A
    const liveVerifyA = await fetch(`${base}/api/ledger/verify?mode=LIVE_MAINNET`, { headers: { Cookie: cookieA } });
    assert.equal((await liveVerifyA.json()).verification.ok, true);

    const csvA = await fetch(`${base}/api/ledger/export?format=csv&mode=LIVE_MAINNET`, { headers: { Cookie: cookieA } });
    assert.equal(csvA.status, 200);
    assert.ok((await csvA.text()).includes('LIVE_MAINNET'));
  } finally {
    stop();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('SoloHost mode omits frame-ancestors CSP for Pi Desktop Electron embedding and uses accurate node probe status', async () => {
  const tmpDir = path.join(os.tmpdir(), `lockguard-test-solo-${Date.now()}`);
  const config = loadConfig({
    PREVIEW_MODE: 'solohost',
    DATA_DIR: tmpDir,
    NODE_PROBE_ENABLED: 'false',
    PORT: '0',
  });
  const { server, stop } = createAppServer(config, { fetchImpl: createMockHorizonFetch() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const res = await fetch(`${base}/api/state`);
    assert.equal(res.status, 200);
    const csp = res.headers.get('content-security-policy');
    assert.ok(!csp.includes('frame-ancestors'), `SoloHost mode must omit frame-ancestors, got: ${csp}`);
    assert.equal(res.headers.get('x-frame-options'), null);

    const body = await res.json();
    assert.equal(body.nodeProbe.status, 'DISABLED');
    assert.ok(body.nodeProbe.message.includes('non-hairpin NAT'));
  } finally {
    stop();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('X-Forwarded-For spoofing does NOT bypass rate limit when TRUST_PROXY=false, and works only when TRUST_PROXY=true', async () => {
  // Case 1: TRUST_PROXY=false (default) -> spoofed X-Forwarded-For ignored
  const cfgNoTrust = loadConfig({
    PREVIEW_MODE: 'read-only-stateless',
    TRUST_PROXY: 'false',
    RATE_LIMIT_PER_MIN: '5',
    PORT: '0',
  });
  const s1 = createAppServer(cfgNoTrust, { fetchImpl: createMockHorizonFetch() });
  await new Promise((resolve) => s1.server.listen(0, '127.0.0.1', resolve));
  const base1 = `http://127.0.0.1:${s1.server.address().port}`;

  try {
    for (let i = 1; i <= 5; i += 1) {
      const r = await fetch(`${base1}/api/state`, { headers: { 'X-Forwarded-For': `198.51.100.${i}` } });
      assert.equal(r.status, 200);
    }
    // 6th request with yet another spoofed X-Forwarded-For MUST still hit 429!
    const blocked = await fetch(`${base1}/api/state`, { headers: { 'X-Forwarded-For': '203.0.113.99' } });
    assert.equal(blocked.status, 429);
  } finally {
    s1.stop();
    await new Promise((resolve) => s1.server.close(resolve));
  }

  // Case 2: TRUST_PROXY=true -> distinct client IPs in X-Forwarded-For get separate buckets
  const cfgTrust = loadConfig({
    PREVIEW_MODE: 'read-only-stateless',
    TRUST_PROXY: 'true',
    RATE_LIMIT_PER_MIN: '5',
    PORT: '0',
  });
  const s2 = createAppServer(cfgTrust, { fetchImpl: createMockHorizonFetch() });
  await new Promise((resolve) => s2.server.listen(0, '127.0.0.1', resolve));
  const base2 = `http://127.0.0.1:${s2.server.address().port}`;

  try {
    for (let i = 1; i <= 5; i += 1) {
      const r = await fetch(`${base2}/api/state`, { headers: { 'X-Forwarded-For': '198.51.100.10' } });
      assert.equal(r.status, 200);
    }
    const blockedSameIp = await fetch(`${base2}/api/state`, { headers: { 'X-Forwarded-For': '198.51.100.10' } });
    assert.equal(blockedSameIp.status, 429);

    const allowedOtherIp = await fetch(`${base2}/api/state`, { headers: { 'X-Forwarded-For': '198.51.100.11' } });
    assert.equal(allowedOtherIp.status, 200);
  } finally {
    s2.stop();
    await new Promise((resolve) => s2.server.close(resolve));
  }
});

test('healthz version and Stitch Obsidian Vault UI HTML contract (zero CDN, zero placeholders, 3 tabs, instant preload)', async () => {
  const config = loadConfig({
    PREVIEW_MODE: 'read-only-stateless',
    PORT: '0',
    POLL_INTERVAL_SEC: '10',
  });
  const { server, stop } = createAppServer(config, { fetchImpl: createMockHorizonFetch() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await (await fetch(`${base}/healthz`)).json();
    assert.equal(health.status, 'ok');
    assert.equal(health.version, '1.4.0');
    assert.equal(health.commit, null);

    const html = await (await fetch(`${base}/`)).text();
    assert.ok(html.includes('Rescue Desk'), 'Expected Rescue Desk tab');
    assert.ok(html.includes('data-nav="checklist">Checklist<'), 'Expected Checklist tab');
    assert.ok(html.includes('Sweeper Risk Lab'), 'Expected Sweeper Risk Lab tab');
    assert.ok(html.includes('id="quick-key-input"'), 'Expected the wallet address input on the first screen');
    assert.ok(!/GUARD ARMED|Watchtower Active|Alert Armed/i.test(html), 'Initial HTML must not claim that a wallet is being watched');
    assert.ok(html.includes('id="countdown-clock"'), 'Expected single-line countdown clock');
    assert.ok(html.includes('Wallet Watch Status'), 'Expected Wallet Watch Status card');
    assert.ok(html.includes('Tracked Claimable Balances'), 'Expected Tracked Claimable Balances table');
    assert.ok(html.includes('Zero private keys stored in browser. Read-only watchtower.'), 'Expected honest watch-only label');
    assert.ok(html.includes('/sample-snapshot.js'), 'Expected verified sample snapshot preload script');

    // Verify ZERO external CDN dependencies, ZERO em dashes, and ZERO Stitch v1/v2 dummy placeholders
    for (const forbidden of [
      'cdn.tailwindcss.com',
      'fonts.googleapis.com',
      'fonts.gstatic.com',
      'Material+Symbols',
      '\u2014',
      'G...4X9K',
      'GB4X...9K2Q',
      'G9KM...4T8P',
      '3d 17:50:26',
      '1,240.50 Pi',
      '1,420.80 Pi',
      '245.55 Pi',
      '850.00 Pi',
      '420.00 Pi',
      '2,510.50 Pi',
      'CB-89A1',
      'CB-90C4',
      'CB-91E2',
      'CB-94B7',
      'CB-97F0',
      '65.00 Pi',
      '82.00 Pi',
      '110.25 Pi',
      '145.00 Pi',
      'Oct 24, 2025',
      'Nov 12, 2025',
      'Jan 05, 2026',
      'Dec 19, 04:30',
      '42ms avg RPC latency',
      'Sequence #849201',
      'Ledger Nano X',
      'Pre-Signed Claim',
      'Local signing only',
      'Atomic Sweep Armed',
      '0.02 Pi Fee Buffer Funded',
      'Pre-signed offline',
      '85% Within 12s',
      '--:--:--',
    ]) {
      assert.ok(!html.includes(forbidden), `Initial HTML must not contain forbidden CDN/dummy string: ${forbidden}`);
    }

    // Verify sample-snapshot.js is served cleanly with zero external deps
    const snapRes = await fetch(`${base}/sample-snapshot.js`);
    assert.equal(snapRes.status, 200);
    const snapJs = await snapRes.text();
    assert.ok(snapJs.includes(SAMPLE_MAINNET_PUBLIC_KEY));
    assert.ok(snapJs.includes('buildVerifiedSampleState'));
    assert.ok(snapJs.includes('VERIFIED_TELEMETRY'));
  } finally {
    stop();
    await new Promise((resolve) => server.close(resolve));
  }
});
