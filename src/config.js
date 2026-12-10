import path from 'node:path';

export const SAMPLE_MAINNET_PUBLIC_KEY = 'GBKIF7SEHC5H2GQ4I3HMAN3L4X3WJA6ONPTSM3LXFQWDWWQTCFKNCGNG';
export const DEFAULT_HORIZON_URL = 'https://api.mainnet.minepi.com';
export const DEFAULT_EXPLORER_BASE = 'https://blockexplorer.minepi.com/mainnet';

function parseBoundedInt(raw, fallback, min, max) {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseBool(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const norm = String(raw).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(norm)) return true;
  if (['0', 'false', 'no', 'off'].includes(norm)) return false;
  return fallback;
}

function parseList(raw) {
  if (!raw) return [];
  return String(raw)
    .split(/[,\n\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Loads runtime configuration from process.env with safe bounds.
 * Enforces POLL_INTERVAL_SEC >= 10 to respect Pi Mainnet Horizon x-ratelimit-limit (101/min).
 */
export function loadConfig(env = process.env) {
  const rawMode = String(env.PREVIEW_MODE ?? 'solohost').trim().toLowerCase();
  const isPreviewMode = rawMode === 'read-only-stateless' || rawMode === 'preview';
  const previewMode = isPreviewMode ? 'read-only-stateless' : 'solohost';

  const port = parseBoundedInt(env.PORT, 8080, 1, 65535);
  const host = String(env.HOST || '0.0.0.0').trim();
  const horizonUrl = String(env.HORIZON_URL || DEFAULT_HORIZON_URL).trim().replace(/\/+$/, '');
  const explorerBase = String(env.EXPLORER_BASE || DEFAULT_EXPLORER_BASE).trim().replace(/\/+$/, '');

  const watchPublicKeys = parseList(env.WATCH_PUBLIC_KEYS);
  const allowedRecipients = parseList(env.ALLOWED_RECIPIENTS);

  const pollFloor = Math.max(10, watchPublicKeys.length * 4);
  const pollIntervalSec = parseBoundedInt(env.POLL_INTERVAL_SEC, Math.max(30, pollFloor), pollFloor, 86400);
  const lockupWarnHours = parseBoundedInt(env.LOCKUP_WARN_HOURS, 24, 1, 24 * 365);
  const sweeperThresholdPct = parseBoundedInt(env.SWEEPER_THRESHOLD_PCT, 85, 10, 100);
  const maxReceipts = parseBoundedInt(env.MAX_RECEIPTS, 100000, 100, 1000000);

  const nodeHost = String(env.NODE_HOST || '').trim();
  const nodePort = parseBoundedInt(env.NODE_PORT, 31400, 1, 65535);
  // In preview mode, on-demand public TCP probing is enabled under strict SSRF guards
  const nodeProbeEnabled = isPreviewMode ? true : parseBool(env.NODE_PROBE_ENABLED, true);

  const dataDir = isPreviewMode ? ':memory:' : path.resolve(String(env.DATA_DIR || './data'));
  const dbPath = isPreviewMode ? ':memory:' : path.join(dataDir, 'lockguard.db');
  const webhookUrl = isPreviewMode ? '' : String(env.WEBHOOK_URL || '').trim();
  const rateLimitPerMin = parseBoundedInt(env.RATE_LIMIT_PER_MIN, 60, 5, 600);

  // Reverse proxy header trust (default false so callers cannot spoof X-Forwarded-For)
  const trustProxy = parseBool(env.TRUST_PROXY, false);
  const trustedProxies = parseList(env.TRUSTED_PROXIES);

  // Preview visitor session isolation bounds
  const maxPreviewSessions = parseBoundedInt(env.MAX_PREVIEW_SESSIONS, 200, 10, 2000);
  const previewSessionTtlMs = parseBoundedInt(env.PREVIEW_SESSION_TTL_MIN, 30, 1, 240) * 60 * 1000;

  return {
    port,
    host,
    previewMode,
    isPreviewMode,
    horizonUrl,
    explorerBase,
    watchPublicKeys,
    allowedRecipients,
    pollIntervalSec,
    lockupWarnHours,
    sweeperThresholdPct,
    maxReceipts,
    nodeHost,
    nodePort,
    nodeProbeEnabled,
    dataDir,
    dbPath,
    webhookUrl,
    rateLimitPerMin,
    trustProxy,
    trustedProxies,
    maxPreviewSessions,
    previewSessionTtlMs,
    samplePublicKey: SAMPLE_MAINNET_PUBLIC_KEY,
  };
}
