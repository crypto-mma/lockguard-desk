// Webhook dispatcher supporting Discord, Slack, and generic JSON endpoints
// (plus Telegram bot API sendMessage URLs). Never logs or echoes WEBHOOK_URL.

export async function dispatchWebhook(webhookUrl, receipt, options = {}) {
  if (!webhookUrl) {
    return { sent: false, skipped: true, reason: 'NO_WEBHOOK_CONFIGURED' };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxRetries = options.maxRetries ?? 1;

  const badge = receipt.sourceMode === 'SIMULATED_REPLAY' ? '[SIMULATED REPLAY]' : '[LIVE MAINNET]';
  const text = `${badge} [${receipt.severity}] ${receipt.eventType}: ${receipt.summary} (seq #${receipt.seq}, sha256=${String(receipt.currHash).slice(0, 16)}...)`;

  // Compatible with Discord (`content`), Slack (`text`), and generic JSON consumers
  const payload = {
    content: text,
    text,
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
  return { sent: false, error: `Webhook delivery failed (${lastErr})` };
}
