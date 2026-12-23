// Proves the first-screen promise end to end: real server processes, a real (headless) Chrome,
// a fake Horizon and a local webhook receiver. No message leaves this computer.
//
//   npm run verify:alerts                     10-second polling, about a minute
//   npm run verify:alerts -- --poll 30        the default SoloHost polling interval
//   npm run verify:alerts -- --shots <dir>    where to save the screen captures
//
// Needs Google Chrome or Chromium. Set CHROME_PATH when it is not in a usual place.

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';
import { encodeStrKey } from '../src/core/guard.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: args } = parseArgs({ options: { poll: { type: 'string', default: '10' }, shots: { type: 'string' } } });
const POLL_SEC = Math.max(10, Number(args.poll) || 10);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lockguard-verify-'));
const SHOTS = path.resolve(args.shots ?? fs.mkdtempSync(path.join(os.tmpdir(), 'lockguard-shots-')));
const VIEWPORTS = [[390, 844], [1440, 900]];
// One polling interval plus the time the check itself takes
const ALERT_LIMIT_MS = POLL_SEC * 1000 + 2000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const newKey = () => encodeStrKey(6 << 3, crypto.randomBytes(32));
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const children = new Set();

async function waitFor(what, check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Timed out after ${timeoutMs}ms: ${what}`);
}

// ---------------------------------------------------------------- fake Horizon

const wallets = new Map();

function addWallet(key = newKey()) {
  wallets.set(key, { balance: 1000, payments: [], requests: 0, isDown: false });
  return key;
}

/** Takes 950 of 1,000 Pi out of the wallet, split into equal payments in the same second. */
function drain(key, parts = 1, daysAgo = 0) {
  const wallet = wallets.get(key);
  const createdAt = new Date(Date.now() - daysAgo * 86400_000).toISOString().replace(/\.\d+Z$/, 'Z');
  const thief = newKey();
  wallet.balance = 50;
  wallet.payments = Array.from({ length: parts }, (_, i) => ({
    id: String(parts - i),
    type: 'payment',
    created_at: createdAt,
    from: key,
    to: thief,
    amount: (950 / parts).toFixed(7),
    asset_type: 'native',
    transaction_hash: crypto.randomBytes(32).toString('hex'),
  }));
  return Date.now();
}

const horizon = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://horizon');
  const key = url.searchParams.get('claimant') ?? url.pathname.split('/')[2];
  const wallet = wallets.get(key);
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (!wallet) return send(404, {});
  wallet.requests += 1;
  if (wallet.isDown) return send(503, {});
  if (url.pathname.endsWith('/payments')) return send(200, { _embedded: { records: wallet.payments } });
  if (url.pathname === '/claimable_balances') {
    const inDays = (days) => String(Math.floor(Date.now() / 1000) + days * 86400);
    const records = [[5, '98.5500000'], [40, '250.0000000']].map(([days, amount]) => ({
      id: crypto.createHash('sha256').update(`${key}${days}`).digest('hex'),
      amount,
      asset: 'native',
      claimants: [{ destination: key, predicate: { not: { abs_before_epoch: inDays(days) } } }],
    }));
    return send(200, { _embedded: { records } });
  }
  return send(200, { id: key, balances: [{ asset_type: 'native', balance: wallet.balance.toFixed(7) }] });
});

/** Waits for the next background check to finish, so the drain that follows waits the longest possible time. */
async function afterNextCheck(key) {
  const wallet = wallets.get(key);
  const before = wallet.requests;
  await waitFor('next background check', () => wallet.requests >= before + 3, POLL_SEC * 1000 + 5000);
  await sleep(300);
}

// ------------------------------------------------------------ webhook receiver

const hooks = [];
const failuresLeft = new Map(); // path -> how many more times to answer 500
const receiver = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    const isFailing = failuresLeft.get(req.url) > 0;
    if (isFailing) failuresLeft.set(req.url, failuresLeft.get(req.url) - 1);
    hooks.push({ path: req.url, atMs: Date.now(), status: isFailing ? 500 : 200, payload: JSON.parse(body) });
    res.writeHead(isFailing ? 500 : 200).end();
  });
});

// ------------------------------------------------------------- LockGuard Desk

async function freePort() {
  const probe = net.createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** Starts the app with the same blank strings SoloHost passes for settings left empty. */
async function startApp({ port, dataDir, settings = {} }) {
  const child = spawn(process.execPath, ['--no-warnings', 'src/server.js'], {
    cwd: ROOT,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      PATH: process.env.PATH,
      PORT: String(port),
      HOST: '127.0.0.1',
      PREVIEW_MODE: 'solohost',
      DATA_DIR: dataDir,
      HORIZON_URL: `http://127.0.0.1:${horizon.address().port}`,
      POLL_INTERVAL_SEC: String(POLL_SEC),
      WATCH_PUBLIC_KEYS: '',
      ALLOWED_RECIPIENTS: '',
      NODE_HOST: '',
      WEBHOOK_URL: '',
      ...settings,
    },
  });
  children.add(child);
  await waitFor('server start', () => fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok, () => false), 10_000);
  return child;
}

async function stopChild(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), 3000);
    await exited;
    clearTimeout(force);
  }
  children.delete(child);
}

// --------------------------------------------------------------------- Chrome

function findChrome() {
  const found = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].find((file) => file && fs.existsSync(file));
  if (!found) throw new Error('Chrome not found. Set CHROME_PATH.');
  return found;
}

async function startChrome() {
  const profile = path.join(TMP, 'chrome');
  const child = spawn(findChrome(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', 'about:blank',
  ], { stdio: 'ignore' });
  children.add(child);
  const portFile = path.join(profile, 'DevToolsActivePort');
  const [port, wsPath] = await waitFor('Chrome start', () => {
    const lines = fs.existsSync(portFile) ? fs.readFileSync(portFile, 'utf8').split('\n') : [];
    return lines.length >= 2 && lines;
  }, 20_000);

  const socket = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const pending = new Map();
  let lastId = 0;
  const pageErrors = [];
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails.exception?.description);
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(msg.error.message));
    else waiter.resolve(msg.result);
  };
  const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
    lastId += 1;
    pending.set(lastId, { resolve, reject });
    socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
  });

  async function openPage(url) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    const resize = ([width, height]) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await call('Runtime.enable');
    await call('Page.enable');
    await resize(VIEWPORTS[1]);
    await call('Page.navigate', { url });
    await waitFor('page load', () => evaluate('document.readyState === "complete" && location.href !== "about:blank"'), 10_000);
    // Gone after a reload, so it proves the screen changed by itself
    await evaluate('window.notReloaded = true');

    return {
      evaluate,
      read: () => evaluate(`({
        pill: document.getElementById('hero-guard-text').textContent,
        topbar: document.getElementById('topbar-status-text').textContent,
        notice: document.getElementById('alert-channel-notice').textContent,
        strip: document.getElementById('global-alert-strip').classList.contains('visible') ? document.getElementById('global-alert-message').textContent : '',
        badge: document.getElementById('readiness-badge').textContent,
        watching: document.querySelector('#readiness-row-sweeper .readiness-sub')?.textContent,
        notReloaded: window.notReloaded === true,
      })`),
      enterWallet: (key) => evaluate(`(() => {
        document.getElementById('quick-key-input').value = ${JSON.stringify(key)};
        document.getElementById('quick-watch-submit').click();
      })()`),
      async capture(name) {
        await waitFor('toast to close', () => evaluate('document.getElementById("toast").hidden'), 6000);
        const overflow = [];
        for (const viewport of VIEWPORTS) {
          await resize(viewport);
          await evaluate('window.scrollTo(0, 0)');
          await sleep(400);
          const { data } = await call('Page.captureScreenshot', { format: 'png' });
          const file = path.join(SHOTS, `${name}-${viewport.join('x')}.png`);
          fs.writeFileSync(file, Buffer.from(data, 'base64'));
          overflow.push(await evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'));
          captures.push({ file, overflowPx: overflow.at(-1) });
        }
      },
    };
  }
  return { child, openPage, pageErrors };
}

// ----------------------------------------------------------------------- cases

const captures = [];
const webhookFor = (name) => `http://127.0.0.1:${receiver.address().port}/${name}`;
const hooksFor = (name) => hooks.filter((h) => h.path === `/${name}`);

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const waitForPill = async (page, pattern, timeoutMs) => waitFor(`screen shows ${pattern}`, async () => {
  const screen = await page.read();
  return pattern.test(screen.pill) && screen;
}, timeoutMs);

async function drainAndMeasure(page, key, name, { parts = 1 } = {}) {
  await afterNextCheck(key);
  expect(!/^ALERT/.test((await page.read()).pill), 'the screen showed an alert before the drain');
  const drainedAt = drain(key, parts);
  const screen = await waitForPill(page, /^ALERT/, ALERT_LIMIT_MS + 5000);
  const alertMs = Date.now() - drainedAt;
  expect(alertMs <= ALERT_LIMIT_MS, `alert took ${alertMs}ms, limit ${ALERT_LIMIT_MS}ms`);
  expect(screen.notReloaded, 'the page was reloaded');
  expect(screen.pill.endsWith('95.00% SENT OUT IN 60 MIN'), `status said: ${screen.pill}`);
  expect(screen.badge === 'Drain alert', `readiness badge said: ${screen.badge}`);
  expect(/950\.00 Pi \(95\.00% of the balance\) was sent out of/.test(screen.strip), `alert strip said: ${screen.strip}`);
  await sleep(1500);
  const alerts = hooksFor(name).filter((h) => h.payload.lockguard.eventType === 'SWEEPER_ALERT');
  return { alertMs, webhook: alerts.length ? `arrived (${((alerts[0].atMs - drainedAt) / 1000).toFixed(1)}s, ${alerts.length} message)` : 'none sent', webhookCount: alerts.length };
}

async function setUp(name, { settings, isPreview = false } = {}) {
  const port = await freePort();
  const dataDir = path.join(TMP, name);
  const options = { port, dataDir, settings: { ...settings, ...(isPreview && { PREVIEW_MODE: 'read-only-stateless' }) } };
  const child = await startApp(options);
  const page = await chrome.openPage(`http://127.0.0.1:${port}/`);
  return { options, child, page, dataDir };
}

const cases = {
  'Both settings blank': async () => {
    const { page } = await setUp('blank');
    await waitForPill(page, /^SAMPLE WALLET . NOT WATCHED$/, 8000);
    await page.capture('sample-wallet');
    const key = addWallet();
    await page.enterWallet(key);
    const normal = await waitForPill(page, /^WATCHING/, 8000);
    expect(/^Alerts show on this screen only/.test(normal.notice), `notice said: ${normal.notice}`);
    await page.capture('alerts-off');
    const result = await drainAndMeasure(page, key, 'blank');
    expect(result.webhookCount === 0, 'a webhook arrived without a webhook setting');
    await page.capture('alert-screen-only');
    return result;
  },
  'WATCH_PUBLIC_KEYS only': async () => {
    const key = addWallet();
    const { page } = await setUp('keys', { settings: { WATCH_PUBLIC_KEYS: key } });
    await waitForPill(page, /^WATCHING/, 8000);
    const result = await drainAndMeasure(page, key, 'keys');
    expect(result.webhookCount === 0, 'a webhook arrived without a webhook setting');
    return result;
  },
  'Both settings filled in': async () => {
    const key = addWallet();
    const { page } = await setUp('both', { settings: { WATCH_PUBLIC_KEYS: key, WEBHOOK_URL: webhookFor('both') } });
    const normal = await waitForPill(page, /^WATCHING/, 8000);
    expect(/^Alerts show here and go to your webhook/.test(normal.notice), `notice said: ${normal.notice}`);
    expect(normal.badge === 'Ready', `readiness badge said: ${normal.badge}`);
    await page.capture('normal');
    const result = await drainAndMeasure(page, key, 'both');
    expect(result.webhookCount === 1, `expected 1 webhook, got ${result.webhookCount}`);
    await page.capture('alert');
    return result;
  },
  'Preview mode': async () => {
    const { page, dataDir } = await setUp('preview', { isPreview: true, settings: { WEBHOOK_URL: webhookFor('preview') } });
    const key = addWallet();
    await page.enterWallet(key);
    await waitFor('wallet shown', () => page.evaluate(`document.getElementById('topbar-wallet-key').textContent.startsWith('${key.slice(0, 6)}')`), 8000);
    const screen = await waitForPill(page, /^PREVIEW . NO ALERTS$/, 5000);
    expect(/does not send alerts.*SoloHost/.test(screen.notice), `notice said: ${screen.notice}`);
    expect(screen.badge === 'Preview', `readiness badge said: ${screen.badge}`);
    await page.capture('preview-notice');
    const requestsBefore = wallets.get(key).requests;
    drain(key);
    await sleep(ALERT_LIMIT_MS);
    expect(wallets.get(key).requests === requestsBefore, 'preview kept checking the visitor wallet');
    expect(!fs.existsSync(dataDir), 'preview wrote to disk');
    expect(hooksFor('preview').length === 0, 'preview sent a webhook');
    return { alertMs: null, webhook: 'none sent', note: '0 background checks, 0 files written, notice shown' };
  },
  'Blank, wallet entered, server restarted': async () => {
    const { page, options, child } = await setUp('restart');
    const key = addWallet();
    await page.enterWallet(key);
    await waitForPill(page, /^WATCHING/, 8000);
    await stopChild(child);
    await waitForPill(page, /^NOT CONNECTED$/, 15_000);
    await startApp(options);
    await waitForPill(page, /^WATCHING/, 15_000);
    const result = await drainAndMeasure(page, key, 'restart');
    return { ...result, note: 'screen said NOT CONNECTED while the server was down' };
  },
  '10 x 95 Pi in the same second': async () => {
    const { page } = await setUp('split');
    const key = addWallet();
    await page.enterWallet(key);
    await waitForPill(page, /^WATCHING/, 8000);
    return drainAndMeasure(page, key, 'split', { parts: 10 });
  },
  'Drain while the sample alert is open': async () => {
    const { page } = await setUp('sample-open');
    const key = addWallet();
    await page.enterWallet(key);
    await waitForPill(page, /^WATCHING/, 8000);
    await page.evaluate("document.getElementById('dry-run-btn').click()");
    await waitForPill(page, /^SAMPLE ALERT/, 5000);
    return drainAndMeasure(page, key, 'sample-open');
  },
  'Webhook answers 500 twice, then 200': async () => {
    const key = addWallet();
    failuresLeft.set('/retry', 2);
    const { page } = await setUp('retry', { settings: { WATCH_PUBLIC_KEYS: key, WEBHOOK_URL: webhookFor('retry') } });
    await waitForPill(page, /^WATCHING/, 8000);
    const { alertMs } = await drainAndMeasure(page, key, 'retry');
    const failed = await page.read();
    expect(/^The last alert could not be delivered/.test(failed.notice), `notice said: ${failed.notice}`);
    await page.capture('delivery-failed');
    await waitFor('delivery', () => hooksFor('retry').some((h) => h.status === 200), POLL_SEC * 2000 + 5000);
    await sleep(POLL_SEC * 1000 + 2000);
    const statuses = hooksFor('retry').map((h) => h.status);
    expect(statuses.join() === '500,500,200', `webhook answers: ${statuses}`);
    expect(/^Alerts show here and go to your webhook\. Last one delivered/.test((await page.read()).notice), 'the screen still shows a failure');
    return { alertMs, webhook: 'arrived, 1 message, on the 3rd try', note: 'screen said that the alert could not be delivered, then that it was' };
  },
  'Drain from 21 days ago': async () => {
    const { page } = await setUp('old', { settings: { WEBHOOK_URL: webhookFor('old') } });
    const key = addWallet();
    drain(key, 1, 21);
    await page.enterWallet(key);
    const screen = await waitForPill(page, /^ALERT . 95\.00% SENT OUT ON [A-Z]{3} \d+, \d{4}$/, 8000);
    expect(/sent out on [A-Z][a-z]{2} \d+, \d{4}$/.test(screen.watching), `status card said: ${screen.watching}`);
    const day = new Date(Date.now() - 21 * 86400_000).toISOString().slice(0, 10);
    const [hook] = await waitFor('webhook', () => hooksFor('old').length > 0 && hooksFor('old'), 5000);
    expect(hook.payload.content.includes(`last payment ${day}`), `webhook said: ${hook.payload.content}`);
    await page.capture('old-drain');
    return { alertMs: null, alert: 'shown at once, with its date', webhook: 'arrived, 1 message, with its date' };
  },
  'Horizon stops answering': async () => {
    const { page } = await setUp('horizon-down');
    const key = addWallet();
    await page.enterWallet(key);
    await waitForPill(page, /^WATCHING/, 8000);
    wallets.get(key).isDown = true;
    const screen = await waitForPill(page, /^LAST CHECK FAILED$/, ALERT_LIMIT_MS + 5000);
    expect(screen.watching === 'Not on for this wallet', `readiness card said: ${screen.watching}`);
    expect(screen.badge === 'Check failed', `readiness badge said: ${screen.badge}`);
    await page.capture('check-failed');
    return { alertMs: null, webhook: 'none sent', note: 'screen said LAST CHECK FAILED, not normal' };
  },
};

// ------------------------------------------------------------------------- run

let chrome;
let failed = 0;
try {
  fs.mkdirSync(SHOTS, { recursive: true });
  addWallet(SAMPLE_MAINNET_PUBLIC_KEY);
  await Promise.all([listen(horizon), listen(receiver)]);
  chrome = await startChrome();
  console.log(`Polling every ${POLL_SEC}s. Each drain moves 950 of 1,000 Pi right after a check, the slowest moment.\n`);

  const rows = await Promise.all(Object.entries(cases).map(async ([name, run]) => {
    try {
      return { name, ok: true, ...(await run()) };
    } catch (err) {
      return { name, ok: false, note: err.message };
    }
  }));

  console.log('| Case | Result | Drain to alert on screen | Webhook | Note |');
  console.log('| --- | --- | --- | --- | --- |');
  for (const row of rows) {
    const alert = row.alertMs ? `${(row.alertMs / 1000).toFixed(1)}s` : row.alert ?? 'no alert';
    console.log(`| ${row.name} | ${row.ok ? 'PASS' : 'FAIL'} | ${alert} | ${row.webhook ?? '-'} | ${row.note ?? ''} |`);
  }
  console.log('\nScreen captures (horizontal overflow):');
  for (const { file, overflowPx } of captures) console.log(`  ${overflowPx}px  ${file}`);
  for (const error of chrome.pageErrors) console.log(`Page error: ${error}`);
  failed = rows.filter((row) => !row.ok).length + captures.filter((c) => c.overflowPx > 0).length + chrome.pageErrors.length;
  console.log(failed ? `\nFAILED: ${failed} problem(s).` : '\nAll cases passed.');
} finally {
  await Promise.all([...children].map(stopChild));
  horizon.close();
  receiver.close();
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
