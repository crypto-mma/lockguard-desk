import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../src/config.js';
import { encodeStrKey } from '../src/core/guard.js';
import { createAppServer } from '../src/server.js';
import '../public/guard-status.js';

const { describeWatch, describeReadiness, listDrains } = globalThis.LockGuardStatus;
const keyOf = (byte) => encodeStrKey(6 << 3, new Uint8Array(32).fill(byte));
const WALLET = keyOf(1);
const THIEF = keyOf(2);

/** Horizon stand-in for one wallet; change `balance`, `payments` or `isDown` between checks. */
function createFakeHorizon() {
  const wallet = { balance: 1000, payments: [], isDown: false, requests: 0 };
  const fetchImpl = async (url) => {
    wallet.requests += 1;
    const isPayments = String(url).includes('/payments');
    const isClaimables = String(url).includes('/claimable_balances');
    let body = { balances: [{ asset_type: 'native', balance: String(wallet.balance) }] };
    if (isPayments) body = { _embedded: { records: wallet.payments } };
    if (isClaimables) body = { _embedded: { records: [] } };
    return { ok: !wallet.isDown, status: wallet.isDown ? 503 : 200, headers: new Headers(), json: async () => body };
  };
  const drain = () => {
    wallet.balance = 50;
    wallet.payments = [{ id: '1', type: 'payment', created_at: new Date().toISOString(), from: WALLET, to: THIEF, amount: '950', asset_type: 'native', transaction_hash: 'tx' }];
  };
  return { wallet, fetchImpl, drain };
}

async function withServer(env, fetchImpl, run) {
  const config = loadConfig({ PREVIEW_MODE: 'solohost', NODE_PROBE_ENABLED: 'false', ...env });
  const { server, engine, stop } = createAppServer(config, { fetchImpl });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (route, body, headers = {}) => {
    const res = await fetch(`${base}${route}`, body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers },
      body: JSON.stringify(body),
    });
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: res.status, body: await res.json() };
  };
  try {
    return await run({ call, engine });
  } finally {
    stop();
    await new Promise((resolve) => server.close(resolve));
  }
}

function tempDataDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lockguard-watch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('a wallet entered on the screen is still watched after a restart and its drain is found', async (t) => {
  const DATA_DIR = tempDataDir(t);
  const { fetchImpl, drain } = createFakeHorizon();

  await withServer({ DATA_DIR }, fetchImpl, async ({ call }) => {
    const { body } = await call('/api/watch', { publicKey: WALLET });
    assert.equal(body.watch.current.monitored, true);
    assert.equal(body.watch.webhook.configured, false);
  });

  drain();
  await withServer({ DATA_DIR }, fetchImpl, async ({ call, engine }) => {
    assert.deepEqual(engine.monitoredKeys(), [WALLET]);
    const before = engine.revisionId();
    const waiting = call(`/api/watch/status?since=${before}`);
    await engine._runBackgroundTick();
    const { watch } = (await waiting).body;
    assert.notEqual(watch.revision, before);
    assert.equal(watch.wallets[0].drain.ratioPct, 95);
  });
});

test('only public addresses are stored; a secret key is refused and never reaches the disk', async (t) => {
  const DATA_DIR = tempDataDir(t);
  const secret = encodeStrKey(18 << 3, new Uint8Array(32).fill(9));
  await withServer({ DATA_DIR, WATCH_PUBLIC_KEYS: secret }, createFakeHorizon().fetchImpl, async ({ call, engine }) => {
    assert.equal((await call('/api/watch', { publicKey: secret })).body.blockedSecret, true);
    await call('/api/watch', { publicKey: WALLET });
    assert.deepEqual(engine.monitoredKeys(), [WALLET]);
    assert.equal(engine.getWatchStatus().invalidSettingsKeys, 1);
  });
  const db = new DatabaseSync(path.join(DATA_DIR, 'lockguard.db'));
  assert.deepEqual(db.prepare('SELECT public_key FROM watched_wallets').all().map((r) => r.public_key), [WALLET]);
  db.close();
  for (const file of fs.readdirSync(DATA_DIR)) {
    assert.ok(!fs.readFileSync(path.join(DATA_DIR, file)).includes(secret), `${file} contains the secret key`);
  }
});

test('the preview neither keeps a visitor wallet nor checks it in the background', async () => {
  const { wallet, fetchImpl } = createFakeHorizon();
  await withServer({ PREVIEW_MODE: 'read-only-stateless' }, fetchImpl, async ({ call }) => {
    const { body } = await call('/api/watch', { publicKey: WALLET });
    assert.equal(body.watch.isPreviewMode, true);
    assert.equal(body.watch.current.monitored, false);
    assert.deepEqual(body.watch.wallets, []);
    assert.equal(wallet.requests, 3);
  });
});

test('a one-time look is not watched, and a watched wallet can be stopped', async (t) => {
  await withServer({ DATA_DIR: tempDataDir(t) }, createFakeHorizon().fetchImpl, async ({ call }) => {
    assert.deepEqual((await call('/api/watch', { publicKey: WALLET, persist: false })).body.watch.wallets, []);
    assert.equal((await call('/api/watch', { publicKey: WALLET })).body.watch.wallets.length, 1);
    assert.deepEqual((await call('/api/unwatch', { publicKey: WALLET })).body.watch.wallets, []);
    assert.equal((await call('/api/unwatch', { publicKey: WALLET })).status, 404);
  });
});

test('another website cannot change the watch list', async (t) => {
  await withServer({ DATA_DIR: tempDataDir(t) }, createFakeHorizon().fetchImpl, async ({ call, engine }) => {
    for (const route of ['/api/watch', '/api/unwatch']) {
      assert.equal((await call(route, { publicKey: WALLET }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    }
    assert.deepEqual(engine.monitoredKeys(), []);
  });
});

test('a real drain ends an open sample alert', async (t) => {
  const { fetchImpl, drain } = createFakeHorizon();
  await withServer({ DATA_DIR: tempDataDir(t) }, fetchImpl, async ({ call, engine }) => {
    await call('/api/watch', { publicKey: WALLET });
    assert.equal((await call('/api/replay/run', {})).body.mode, 'SIMULATED_REPLAY');
    drain();
    await engine._runBackgroundTick();
    const { body } = await call('/api/state');
    assert.equal(body.mode, 'LIVE_MAINNET');
    assert.equal(body.sweeper.status, 'ALERT');
  });
});

test('healthz reports the commit only when the host provides one', async (t) => {
  const commit = '0123456789abcdef0123456789abcdef01234567';
  process.env.RENDER_GIT_COMMIT = commit;
  t.after(() => { delete process.env.RENDER_GIT_COMMIT; });
  await withServer({ DATA_DIR: tempDataDir(t) }, createFakeHorizon().fetchImpl, async ({ call }) => {
    assert.equal((await call('/healthz')).body.commit, commit);
  });
});

test('status texts follow the real state and never look normal when a check failed or is old', () => {
  const wallet = { publicKey: WALLET, monitored: true, check: 'OK', lastOkAgeMs: 1000, staleAfterMs: 75_000, drain: null };
  const watchOf = (current, extra = {}) => ({
    isPreviewMode: false, pollIntervalSec: 30, current, wallets: [wallet], invalidSettingsKeys: 0, webhook: { configured: false }, ...extra,
  });

  const fine = describeWatch(watchOf(wallet));
  assert.equal(fine.tone, 'safe');
  assert.match(fine.notice, /Outside alerts are off .* this screen only/);
  assert.match(describeWatch(watchOf(wallet, { webhook: { configured: true, lastOk: null } })).notice, /^Outside alerts are on/);
  assert.equal(describeWatch(watchOf(wallet, { webhook: { configured: true, lastOk: false, lastError: 'x' } })).noticeTone, 'bad');

  const notNormal = [
    describeWatch(null),
    describeWatch(watchOf(wallet), { connectionLost: true }),
    describeWatch(watchOf(wallet), { elapsedMs: 80_000 }),
    describeWatch(watchOf({ ...wallet, check: 'FAILED' })),
    describeWatch(watchOf({ ...wallet, check: 'PENDING', lastOkAgeMs: null })),
    describeWatch(watchOf({ ...wallet, monitored: false })),
    describeWatch(watchOf(wallet, { isPreviewMode: true })),
  ];
  for (const view of notNormal) {
    assert.notEqual(view.tone, 'safe', view.pill);
    assert.equal(view.isWatching, false, view.pill);
  }
  assert.match(notNormal.at(-1).notice, /does not send alerts .* SoloHost/);

  const drained = { ...wallet, drain: { outflowTotalPi: 950, ratioPct: 95, windowEnd: '2026-12-23T09:00:00Z' } };
  assert.equal(describeWatch(watchOf(drained)).tone, 'alert');
  assert.equal(listDrains(watchOf(null, { wallets: [drained] })).length, 1);
});

test('the readiness badge says Ready only while the wallet is watched, checked and not drained', () => {
  const wallet = { publicKey: WALLET, monitored: true, check: 'OK', lastOkAgeMs: 1000, staleAfterMs: 75_000, drain: null };
  const drained = { ...wallet, publicKey: THIEF, drain: { outflowTotalPi: 950, ratioPct: 95, windowEnd: '2026-12-23T09:00:00Z' } };
  const badgeOf = (current, extra = {}, options = {}, isSample = false) => {
    const watch = { isPreviewMode: false, pollIntervalSec: 30, current, wallets: [wallet], invalidSettingsKeys: 0, webhook: {}, ...extra };
    return describeReadiness(watch, describeWatch(watch, options), isSample).text;
  };

  assert.equal(badgeOf(wallet), 'Ready');
  assert.equal(badgeOf(drained), 'Drain alert');
  assert.equal(badgeOf(wallet, { wallets: [wallet, drained] }), 'Drain alert', 'a drain on another watched wallet counts too');
  assert.equal(badgeOf({ ...drained, check: 'FAILED' }), 'Drain alert');
  assert.equal(badgeOf({ ...wallet, check: 'FAILED' }), 'Check failed');
  assert.equal(badgeOf(wallet, {}, { elapsedMs: 80_000 }), 'Check failed');
  assert.equal(badgeOf(wallet, {}, { connectionLost: true }), 'Check failed');
  assert.equal(badgeOf({ ...wallet, check: 'PENDING', lastOkAgeMs: null }), 'Checking');
  assert.equal(badgeOf({ ...wallet, monitored: false }), 'Not watching');
  assert.equal(badgeOf({ ...wallet, monitored: false }, { isPreviewMode: true, wallets: [] }), 'Preview');
  assert.equal(badgeOf(wallet, {}, {}, true), 'Sample alert');
  assert.equal(describeReadiness(null, describeWatch(null)).text, 'Checking');
});

test('a drain is described as Pi sent out, never as Pi left', () => {
  const drained = { publicKey: WALLET, monitored: true, check: 'OK', lastOkAgeMs: 0, staleAfterMs: 75_000, drain: { outflowTotalPi: 950, ratioPct: 95, windowEnd: '2026-12-23T09:00:00Z' } };
  const watch = { isPreviewMode: false, pollIntervalSec: 30, current: drained, wallets: [drained], webhook: {} };
  assert.equal(describeWatch(watch).pill, 'ALERT \u00b7 95.00% SENT OUT IN 60 MIN');
  assert.match(describeWatch({ ...watch, isPreviewMode: true }).pill, /95\.00% SENT OUT$/);
  assert.match(listDrains(watch)[0].text, /^950\.00 Pi \(95\.00% of the balance\) was sent out of /);
});
