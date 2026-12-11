import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { loadConfig, SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';
import {
  buildDiscordEmbedPayload,
  buildSamplePreviewReceipt,
  buildTelegramHtmlPayload,
  escapeTelegramHtml,
  ZERO_SECRET_NOTICE,
} from '../src/core/webhook.js';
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
                id: 'cb-webhook-1',
                amount: '50.0000000',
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
        json: async () => ({ _embedded: { records: [] } }),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'x-ratelimit-limit': '101', 'x-ratelimit-remaining': '100' }),
      json: async () => ({
        id: SAMPLE_MAINNET_PUBLIC_KEY,
        balances: [{ asset_type: 'native', balance: '250.0000000' }],
      }),
    };
  };
}

function extractCookiePair(res) {
  const raw = res.headers.get('set-cookie');
  if (!raw) return '';
  return raw.split(';')[0].trim();
}

test('buildDiscordEmbedPayload and buildTelegramHtmlPayload format receipt fields, hashes, badges, and escape HTML safely', () => {
  const receipt = {
    seq: 42,
    sourceMode: 'LIVE_MAINNET',
    eventType: 'SWEEPER_ALERT',
    severity: 'ALERT',
    summary: 'Outflow <script>alert(1)</script> & 90% >= threshold',
    currHash: 'a'.repeat(64),
    prevHash: 'b'.repeat(64),
    createdAt: '2026-12-11T08:00:00.000Z',
    explorerUrl: 'https://blockexplorer.minepi.com/mainnet/tx/deadbeef?a=1&b=2',
  };

  const discord = buildDiscordEmbedPayload(receipt);
  assert.equal(discord.username, 'LockGuard Desk');
  assert.ok(discord.content.includes('[LIVE MAINNET]'));
  assert.equal(discord.embeds.length, 1);
  const embed = discord.embeds[0];
  assert.ok(embed.title.includes('[LIVE MAINNET]'));
  assert.ok(embed.title.includes('SWEEPER_ALERT'));
  assert.equal(embed.description, receipt.summary);
  assert.equal(embed.url, receipt.explorerUrl);
  assert.equal(embed.footer.text, ZERO_SECRET_NOTICE);
  const fieldsText = JSON.stringify(embed.fields);
  assert.ok(fieldsText.includes(receipt.currHash));
  assert.ok(fieldsText.includes(receipt.prevHash));
  assert.ok(fieldsText.includes('#42'));
  assert.ok(fieldsText.includes(receipt.explorerUrl));

  const telegram = buildTelegramHtmlPayload(receipt);
  assert.equal(telegram.parse_mode, 'HTML');
  assert.ok(telegram.text.includes('[LIVE MAINNET]'));
  assert.ok(telegram.text.includes('#42'));
  assert.ok(telegram.text.includes(receipt.currHash));
  assert.ok(telegram.text.includes(receipt.prevHash));
  assert.ok(telegram.text.includes(ZERO_SECRET_NOTICE));
  assert.ok(!telegram.text.includes('<script>'), 'Must escape raw HTML tags in summary');
  assert.ok(telegram.text.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; 90% &gt;= threshold'));
  assert.ok(telegram.text.includes('href="https://blockexplorer.minepi.com/mainnet/tx/deadbeef?a=1&amp;b=2"'));

  assert.equal(escapeTelegramHtml('<a & b>'), '&lt;a &amp; b&gt;');

  // SIMULATED_REPLAY without explorerUrl omits URL cleanly
  const sample = { ...buildSamplePreviewReceipt(), explorerUrl: null };
  const simDiscord = buildDiscordEmbedPayload(sample);
  assert.ok(simDiscord.content.includes('[SIMULATED REPLAY]'));
  assert.equal(simDiscord.embeds[0].url, undefined);
  assert.equal(simDiscord.embeds[0].footer.text, ZERO_SECRET_NOTICE);
  const simTg = buildTelegramHtmlPayload(sample);
  assert.ok(simTg.text.includes('[SIMULATED REPLAY]'));
  assert.ok(!simTg.text.includes('Pi BlockExplorer:'));
});

test('GET and POST /api/webhook/preview support live/replay sources, sample fallback without mutating live ledger, and visitor isolation', async () => {
  const config = loadConfig({
    PREVIEW_MODE: 'read-only-stateless',
    PORT: '0',
    POLL_INTERVAL_SEC: '10',
  });
  const { server, stop } = createAppServer(config, { fetchImpl: createMockHorizonFetch() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Fresh Client A gets SIMULATED_REPLAY sample fallback without mutating ledgers
    const resFallback = await fetch(`${base}/api/webhook/preview`);
    assert.equal(resFallback.status, 200);
    const cookieA = extractCookiePair(resFallback);
    const bodyFallback = await resFallback.json();
    assert.equal(bodyFallback.ok, true);
    assert.equal(bodyFallback.sourceMode, 'SIMULATED_REPLAY');
    assert.equal(bodyFallback.isSampleFallback, true);
    assert.match(bodyFallback.receipt.currHash, /^[0-9a-f]{64}$/);
    assert.match(bodyFallback.receipt.prevHash, /^[0-9a-f]{64}$/);
    assert.ok(bodyFallback.payloads.discord.content.includes('SIMULATED REPLAY'));
    assert.equal(bodyFallback.payloads.discord.embeds[0].footer.text, ZERO_SECRET_NOTICE);
    assert.equal(bodyFallback.payloads.telegram.parse_mode, 'HTML');
    assert.ok(bodyFallback.payloads.telegram.text.includes(ZERO_SECRET_NOTICE));

    const stateAfterFallback = await (await fetch(`${base}/api/state`, { headers: { Cookie: cookieA } })).json();
    assert.equal(stateAfterFallback.counts.liveReceipts, 0, 'Sample fallback must not mutate liveLedger');
    assert.equal(stateAfterFallback.counts.replayReceipts, 0, 'Sample fallback must not mutate replayLedger');

    // 2. Client A watches live account -> GET/POST /api/webhook/preview?source=live returns real LIVE_MAINNET receipt
    const watchRes = await fetch(`${base}/api/watch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ publicKey: SAMPLE_MAINNET_PUBLIC_KEY }),
    });
    assert.equal(watchRes.status, 200);
    const watchState = await watchRes.json();
    assert.ok(watchState.receipts.length >= 2);

    const liveGet = await fetch(`${base}/api/webhook/preview?source=live`, { headers: { Cookie: cookieA } });
    assert.equal(liveGet.status, 200);
    const liveGetBody = await liveGet.json();
    assert.equal(liveGetBody.ok, true);
    assert.equal(liveGetBody.sourceMode, 'LIVE_MAINNET');
    assert.equal(liveGetBody.isSampleFallback, false);
    assert.equal(liveGetBody.receipt.currHash, watchState.receipts[0].currHash);
    assert.ok(liveGetBody.payloads.discord.content.includes('LIVE MAINNET'));
    assert.ok(liveGetBody.payloads.telegram.text.includes(liveGetBody.receipt.currHash));

    const livePostSeq1 = await fetch(`${base}/api/webhook/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ source: 'live', seq: 1 }),
    });
    assert.equal(livePostSeq1.status, 200);
    const liveSeq1Body = await livePostSeq1.json();
    assert.equal(liveSeq1Body.receipt.seq, 1);
    assert.equal(liveSeq1Body.receipt.eventType, 'ACCOUNT_SNAPSHOT');

    // 3. Client A runs fault replay -> POST /api/webhook/preview { source: 'replay' } returns SIMULATED_REPLAY receipt
    assert.equal((await fetch(`${base}/api/replay/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: '{}',
    })).status, 200);

    const replayPost = await fetch(`${base}/api/webhook/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ source: 'replay', seq: 2 }),
    });
    assert.equal(replayPost.status, 200);
    const replayBody = await replayPost.json();
    assert.equal(replayBody.ok, true);
    assert.equal(replayBody.sourceMode, 'SIMULATED_REPLAY');
    assert.equal(replayBody.isSampleFallback, false);
    assert.equal(replayBody.receipt.seq, 2);
    assert.ok(replayBody.payloads.discord.content.includes('SIMULATED REPLAY'));
    assert.ok(replayBody.payloads.telegram.text.includes(replayBody.receipt.currHash));

    // 4. Independent Client B MUST NOT see Client A's live or replay receipts
    const clientBRes = await fetch(`${base}/api/webhook/preview?source=live`);
    assert.equal(clientBRes.status, 200);
    const clientBBody = await clientBRes.json();
    assert.equal(clientBBody.isSampleFallback, true);
    assert.equal(clientBBody.sourceMode, 'SIMULATED_REPLAY');
    assert.notEqual(clientBBody.receipt.currHash, liveGetBody.receipt.currHash);

    // 5. Validation errors: invalid source -> 400, missing seq -> 404
    const badSource = await fetch(`${base}/api/webhook/preview?source=invalid`, { headers: { Cookie: cookieA } });
    assert.equal(badSource.status, 400);
    const missingSeq = await fetch(`${base}/api/webhook/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ source: 'live', seq: 99999 }),
    });
    assert.equal(missingSeq.status, 404);
  } finally {
    stop();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('SoloHost /api/webhook/preview NEVER exposes configured WEBHOOK_URL', async () => {
  const tmpDir = path.join(os.tmpdir(), `lockguard-webhook-solo-${Date.now()}`);
  const secretWebhookUrl = 'https://discord.com/api/webhooks/1234567890/SUPER_SECRET_TOKEN_VALUE';
  const config = loadConfig({
    PREVIEW_MODE: 'solohost',
    DATA_DIR: tmpDir,
    WEBHOOK_URL: secretWebhookUrl,
    NODE_PROBE_ENABLED: 'false',
    PORT: '0',
  });
  const { server, stop } = createAppServer(config, { fetchImpl: createMockHorizonFetch() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const res = await fetch(`${base}/api/webhook/preview`);
    assert.equal(res.status, 200);
    const rawText = await res.text();
    assert.ok(!rawText.includes('SUPER_SECRET_TOKEN_VALUE'), 'WEBHOOK_URL token must never appear in response');
    assert.ok(!rawText.includes('discord.com/api/webhooks'), 'WEBHOOK_URL endpoint must never appear in response');
  } finally {
    stop();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
