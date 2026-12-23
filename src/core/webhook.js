// Webhook dispatcher and alert payload preview builders supporting Discord embeds,
// Telegram HTML messages, Slack, and generic JSON endpoints.
// Never logs, includes, or echoes WEBHOOK_URL or any secret material.

import { DEFAULT_EXPLORER_BASE, SAMPLE_MAINNET_PUBLIC_KEY } from '../config.js';
import { canonicalJson, computeReceiptHash, GENESIS_HASH } from './ledger.js';
import { formatUtcMinute } from './rules.js';

export const ZERO_SECRET_NOTICE = 'Zero-Secret: 0 bytes of seed/passphrase/secret material';

export function escapeTelegramHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeTelegramAttr(value) {
  return escapeTelegramHtml(value).replace(/"/g, '&quot;');
}

export function formatSourceModeBadge(sourceMode) {
  return sourceMode === 'SIMULATED_REPLAY' ? 'SIMULATED REPLAY' : 'LIVE MAINNET';
}

function severityToDiscordColor(severity) {
  switch (String(severity || '').toUpperCase()) {
    case 'ALERT':
      return 0xd92d20;
    case 'WARN':
      return 0xd97706;
    case 'OK':
      return 0x059669;
    default:
      return 0x2563eb;
  }
}

/**
 * Generates a deterministic, clearly tagged SIMULATED_REPLAY sample alert receipt
 * for webhook preview when a session ledger has no receipts yet (zero side effects).
 */
export function buildSamplePreviewReceipt(options = {}) {
  const publicKey = options.publicKey || SAMPLE_MAINNET_PUBLIC_KEY;
  const explorerBase = (options.explorerBase || DEFAULT_EXPLORER_BASE).replace(/\/+$/, '');
  const createdAt = options.createdAt || new Date().toISOString();
  const explorerUrl = `${explorerBase}/account/${publicKey}`;

  const payloadObj = {
    eventHash: 'sample-preview-sweeper-alert',
    sourceMode: 'SIMULATED_REPLAY',
    eventType: 'SWEEPER_ALERT',
    severity: 'ALERT',
    publicKey,
    summary: `Sample simulated sweeper alert: 912.50 Pi (91.25% of pre-window balance) sent to 1 non-allowlisted address, last payment ${formatUtcMinute(createdAt)}`,
    explorerUrl,
    metadata: {
      samplePreview: true,
      outflowRatioPct: 91.25,
      thresholdPct: 85,
      windowMinutes: 60,
    },
    timestamp: createdAt,
  };

  const prevHash = GENESIS_HASH;
  const currHash = computeReceiptHash(prevHash, canonicalJson(payloadObj));

  return {
    seq: 1,
    eventHash: payloadObj.eventHash,
    sourceMode: payloadObj.sourceMode,
    eventType: payloadObj.eventType,
    severity: payloadObj.severity,
    publicKey: payloadObj.publicKey,
    summary: payloadObj.summary,
    explorerUrl: payloadObj.explorerUrl,
    metadata: payloadObj.metadata,
    prevHash,
    currHash,
    createdAt,
  };
}

/**
 * Builds a Discord webhook embed payload for a receipt.
 * Explicitly includes sourceMode badge, receipt seq/type/severity/summary/createdAt,
 * full SHA-256 currHash and prevHash, Pi BlockExplorer URL (if available), and zero-secret notice.
 */
export function buildDiscordEmbedPayload(receipt, options = {}) {
  const sourceMode = receipt.sourceMode === 'SIMULATED_REPLAY' ? 'SIMULATED_REPLAY' : 'LIVE_MAINNET';
  const badge = formatSourceModeBadge(sourceMode);
  const seq = receipt.seq ?? 0;
  const eventType = String(receipt.eventType || 'ALERT');
  const severity = String(receipt.severity || 'INFO');
  const summary = String(receipt.summary || '');
  const currHash = String(receipt.currHash || '');
  const prevHash = String(receipt.prevHash || '');
  const createdAt = String(receipt.createdAt || new Date().toISOString());
  const explorerUrl = receipt.explorerUrl || options.explorerUrl || null;

  const fields = [
    { name: 'Source Mode', value: badge, inline: true },
    { name: 'Receipt Seq', value: `#${seq}`, inline: true },
    { name: 'Severity', value: severity, inline: true },
    { name: 'Event Type', value: eventType, inline: true },
    { name: 'Created At', value: createdAt, inline: true },
    { name: 'SHA-256 currHash', value: `\`${currHash}\``, inline: false },
    { name: 'SHA-256 prevHash', value: `\`${prevHash}\``, inline: false },
  ];

  if (explorerUrl) {
    fields.push({
      name: 'Pi BlockExplorer',
      value: `[Verify on Pi BlockExplorer](${explorerUrl})`,
      inline: false,
    });
  }

  const embed = {
    title: `[${badge}] ${eventType} (${severity})`,
    description: summary,
    color: severityToDiscordColor(severity),
    timestamp: createdAt,
    fields,
    footer: {
      text: ZERO_SECRET_NOTICE,
    },
  };

  if (explorerUrl) {
    embed.url = explorerUrl;
  }

  return {
    username: options.username || 'LockGuard Desk',
    content: `[${badge}] [${severity}] ${eventType} (#${seq})`,
    embeds: [embed],
  };
}

/**
 * Builds a Telegram Bot API HTML sendMessage payload for a receipt.
 * Escapes all dynamic text safely and includes sourceMode badge, receipt metadata,
 * full SHA-256 currHash and prevHash, Pi BlockExplorer link (when present), and zero-secret notice.
 */
export function buildTelegramHtmlPayload(receipt, options = {}) {
  const sourceMode = receipt.sourceMode === 'SIMULATED_REPLAY' ? 'SIMULATED_REPLAY' : 'LIVE_MAINNET';
  const badge = formatSourceModeBadge(sourceMode);
  const seq = receipt.seq ?? 0;
  const eventType = String(receipt.eventType || 'ALERT');
  const severity = String(receipt.severity || 'INFO');
  const summary = String(receipt.summary || '');
  const currHash = String(receipt.currHash || '');
  const prevHash = String(receipt.prevHash || '');
  const createdAt = String(receipt.createdAt || new Date().toISOString());
  const explorerUrl = receipt.explorerUrl || options.explorerUrl || null;

  const lines = [
    `<b>[${escapeTelegramHtml(badge)}] [${escapeTelegramHtml(severity)}] ${escapeTelegramHtml(eventType)}</b>`,
    `<b>Receipt:</b> #${escapeTelegramHtml(String(seq))}`,
    `<b>Summary:</b> ${escapeTelegramHtml(summary)}`,
    `<b>Created At:</b> <code>${escapeTelegramHtml(createdAt)}</code>`,
    `<b>SHA-256 currHash:</b>\n<code>${escapeTelegramHtml(currHash)}</code>`,
    `<b>SHA-256 prevHash:</b>\n<code>${escapeTelegramHtml(prevHash)}</code>`,
  ];

  if (explorerUrl) {
    lines.push(
      `<b>Pi BlockExplorer:</b> <a href="${escapeTelegramAttr(explorerUrl)}">${escapeTelegramHtml(explorerUrl)}</a>`
    );
  }

  lines.push(`<i>${escapeTelegramHtml(ZERO_SECRET_NOTICE)}</i>`);

  return {
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    text: lines.join('\n'),
  };
}

export async function dispatchWebhook(webhookUrl, receipt, options = {}) {
  if (!webhookUrl) {
    return { sent: false, skipped: true, reason: 'NO_WEBHOOK_CONFIGURED' };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxRetries = options.maxRetries ?? 1;

  const badge = `[${formatSourceModeBadge(receipt.sourceMode)}]`;
  const text = `${badge} [${receipt.severity}] ${receipt.eventType}: ${receipt.summary} (seq #${receipt.seq}, sha256=${String(receipt.currHash).slice(0, 16)}...)`;

  // Compatible with Discord (`content` + `embeds`), Slack (`text`), and generic JSON consumers
  const discordPayload = buildDiscordEmbedPayload(receipt);
  const payload = {
    content: text,
    text,
    embeds: discordPayload.embeds,
    lockguard: {
      seq: receipt.seq,
      sourceMode: receipt.sourceMode,
      eventType: receipt.eventType,
      severity: receipt.severity,
      publicKey: receipt.publicKey,
      summary: receipt.summary,
      currHash: receipt.currHash,
      prevHash: receipt.prevHash,
      createdAt: receipt.createdAt,
      explorerUrl: receipt.explorerUrl || null,
      notice: ZERO_SECRET_NOTICE,
    },
  };

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        return { sent: true, status: res.status };
      }
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err?.name === 'AbortError' ? 'TIMEOUT' : (err?.message || 'NETWORK_ERROR');
    }
  }

  // Never include webhookUrl in returned error messages
  return { sent: false, isTimeout: lastErr === 'TIMEOUT', error: `Webhook delivery failed (${lastErr})` };
}
