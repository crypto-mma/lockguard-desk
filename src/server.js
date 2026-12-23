// LockGuard Desk HTTP Server (Node 22 built-in node:http, zero external dependencies).
// Serves REST API (/api/*), health check (/healthz), legal pages (/privacy, /terms),
// and static SPA assets (public/) on PORT (default 8080).
// - In PREVIEW_MODE=read-only-stateless: isolates every visitor into a bounded LRU+TTL
//   in-memory LockGuardEngine via HttpOnly SameSite=Lax cookie `lg_preview_sid`, applies
//   strict `frame-ancestors 'self'` CSP, per-IP rate limiting, and ignores X-Forwarded-For
//   unless TRUST_PROXY=true.
// - In PREVIEW_MODE=solohost: uses single persistent SQLite engine on DATA_DIR/lockguard.db
//   and omits restrictive frame-ancestors/X-Frame-Options so Pi Desktop Electron embeds cleanly.

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { LockGuardEngine } from './core/engine.js';
import { IpRateLimiter } from './core/probe.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const MAX_BODY_BYTES = 32 * 1024;
const PREVIEW_COOKIE_NAME = 'lg_preview_sid';
const WATCH_STATUS_WAIT_MS = 20_000;
const APP_VERSION = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')).version;

/** Commit of the running build when the host or image provides one, otherwise null. */
function resolveBuildCommit(env = process.env) {
  const raw = env.RENDER_GIT_COMMIT || env.GIT_COMMIT || '';
  return /^[0-9a-f]{7,40}$/i.test(raw) ? raw : null;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function buildCsp(isPreviewMode) {
  const base = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
  if (isPreviewMode) {
    // Public internet preview: strict clickjacking protection
    base.push("frame-ancestors 'self'");
  }
  // SoloHost local mode: omit frame-ancestors (and never send X-Frame-Options)
  // so Pi Desktop Electron (file://, app://, https://*.minepi.com, 127.0.0.1:*) embeds cleanly.
  return base.join('; ');
}

function setSecurityHeaders(res, isPreviewMode) {
  res.setHeader('Content-Security-Policy', buildCsp(isPreviewMode));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function sendJson(res, status, payload, isPreviewMode) {
  const body = JSON.stringify(payload);
  setSecurityHeaders(res, isPreviewMode);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendText(res, status, contentType, text, isPreviewMode, extraHeaders = {}) {
  setSecurityHeaders(res, isPreviewMode);
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
    ...extraHeaders,
  });
  res.end(text);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const err = new Error('Request payload too large');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        const err = new Error('Invalid JSON payload');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function normalizeRemoteIp(addr) {
  const s = String(addr || '').trim();
  if (s.startsWith('::ffff:')) return s.slice(7);
  return s || '127.0.0.1';
}

/**
 * Resolves the caller's client IP safely.
 * By default (TRUST_PROXY=false), ignores X-Forwarded-For completely so clients
 * cannot spoof headers to bypass per-IP rate limiting.
 */
export function getClientIp(req, config) {
  const directIp = normalizeRemoteIp(req.socket?.remoteAddress);
  if (!config?.trustProxy) {
    return directIp;
  }

  const trusted = Array.isArray(config.trustedProxies) ? config.trustedProxies : [];
  if (trusted.length > 0 && !trusted.includes(directIp) && !trusted.includes(req.socket?.remoteAddress)) {
    return directIp;
  }

  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    const firstHop = fwd.split(',')[0].trim();
    if (firstHop) return normalizeRemoteIp(firstHop);
  }
  return directIp;
}

function parseCookies(cookieHeader) {
  const map = new Map();
  if (typeof cookieHeader !== 'string' || !cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) map.set(key, val);
  }
  return map;
}

function isHttpsRequest(req, config) {
  if (req.socket?.encrypted) return true;
  if (config.trustProxy) {
    const proto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (proto === 'https') return true;
  }
  return false;
}

/**
 * Bounded LRU + idle-TTL session manager isolating each Read-Only Preview visitor
 * into their own in-memory LockGuardEngine (zero shared state across visitors).
 */
export class PreviewSessionManager {
  constructor(config, deps = {}) {
    this.config = config;
    this.deps = deps;
    this.maxSessions = config.maxPreviewSessions ?? 200;
    this.ttlMs = config.previewSessionTtlMs ?? 30 * 60 * 1000;
    this.sessions = new Map(); // sid -> { engine, lastAccessMs }

    this._sweepTimer = setInterval(() => this.sweepExpired(), Math.min(60000, Math.max(5000, Math.floor(this.ttlMs / 4))));
    this._sweepTimer.unref?.();
  }

  sweepExpired(nowMs = Date.now()) {
    for (const [sid, entry] of this.sessions.entries()) {
      if (nowMs - entry.lastAccessMs > this.ttlMs) {
        this.sessions.delete(sid);
        try { entry.engine.stop(); } catch { /* ignore */ }
      }
    }
  }

  _evictOldestIfFull() {
    while (this.sessions.size >= this.maxSessions) {
      const oldestKey = this.sessions.keys().next().value;
      if (oldestKey === undefined) break;
      const entry = this.sessions.get(oldestKey);
      this.sessions.delete(oldestKey);
      try { entry?.engine.stop(); } catch { /* ignore */ }
    }
  }

  getOrCreate(req, res, nowMs = Date.now()) {
    this.sweepExpired(nowMs);
    const cookies = parseCookies(req.headers?.cookie);
    const rawSid = cookies.get(PREVIEW_COOKIE_NAME);
    const validSid = rawSid && /^[0-9a-f]{32}$/.test(rawSid) ? rawSid : null;

    if (validSid && this.sessions.has(validSid)) {
      const entry = this.sessions.get(validSid);
      // LRU refresh: move to end of Map
      this.sessions.delete(validSid);
      entry.lastAccessMs = nowMs;
      this.sessions.set(validSid, entry);
      return { sid: validSid, engine: entry.engine, created: false };
    }

    this._evictOldestIfFull();
    const sid = crypto.randomBytes(16).toString('hex');
    const engine = new LockGuardEngine(this.config, this.deps);
    this.sessions.set(sid, { engine, lastAccessMs: nowMs });

    const secureAttr = isHttpsRequest(req, this.config) ? '; Secure' : '';
    const cookie = `${PREVIEW_COOKIE_NAME}=${sid}; HttpOnly; SameSite=Lax; Path=/${secureAttr}`;
    res.setHeader('Set-Cookie', cookie);
    return { sid, engine, created: true };
  }

  size() {
    return this.sessions.size;
  }

  stopAll() {
    if (this._sweepTimer) {
      clearInterval(this._sweepTimer);
      this._sweepTimer = null;
    }
    for (const entry of this.sessions.values()) {
      try { entry.engine.stop(); } catch { /* ignore */ }
    }
    this.sessions.clear();
  }
}

function renderLegalHtml(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} - LockGuard Desk</title>
  <link rel="stylesheet" href="/styles.css" />
</head>
<body class="legal-page">
  <div class="legal-container">
    <div class="legal-header">
      <a href="/" class="btn btn-secondary">&lt;- Back to LockGuard Desk</a>
      <h1>${title}</h1>
    </div>
    <article class="card legal-body">
      ${bodyHtml}
    </article>
    <footer class="legal-footer">2026 LockGuard Desk. Zero-Secret Watch-Only Security Operations Utility.</footer>
  </div>
</body>
</html>`;
}

const PRIVACY_HTML = `
  <p><strong>Effective Date:</strong> December 2026</p>
  <h2>1. Zero-Secret Architecture</h2>
  <p>LockGuard Desk is a read-only, non-custodial watchtower. It never requests, transmits, logs, or stores Pi passphrases, 12/24-word mnemonic seed phrases, or <code>S...</code> Ed25519 secret keys. Client-side guards block secret material locally in the browser before any HTTP request is created (0 bytes sent).</p>
  <h2>2. Public Blockchain Data Only</h2>
  <p>LockGuard Desk queries only publicly visible Pi Mainnet Horizon endpoints (<code>https://api.mainnet.minepi.com</code>) using 56-character <code>G...</code> public keys that you supply.</p>
  <h2>3. Two Storage Modes</h2>
  <ul>
    <li><strong>Read-Only Preview Mode (<code>PREVIEW_MODE=read-only-stateless</code>):</strong> Stateless in-memory operation isolated per visitor via an opaque HttpOnly session cookie. Zero bytes are persisted to server disk. Per-IP rate limiting and IPv4/IPv6 SSRF protections apply.</li>
    <li><strong>SoloHost Local Mode (<code>PREVIEW_MODE=solohost</code>):</strong> Receipts and the public <code>G...</code> addresses you choose to watch are stored exclusively inside your own local Docker named volume (<code>lockguard_data:/data/lockguard.db</code>). No telemetry or analytics leave your machine unless you explicitly configure <code>WEBHOOK_URL</code>.</li>
  </ul>
  <h2>4. No Tracking or Third-Party Analytics</h2>
  <p>LockGuard Desk uses no user accounts, no advertising trackers, and no third-party analytics SDKs.</p>
`;

const TERMS_HTML = `
  <p><strong>Effective Date:</strong> December 2026</p>
  <h2>1. Informational Security Monitoring Only</h2>
  <p>LockGuard Desk is an independent open-source watch-only security utility for Pi Mainnet public keys and Pi Node TCP port <code>:31400</code> reachability. It does not execute transactions, hold funds, recover wallets, or provide financial or legal advice.</p>
  <h2>2. Independence</h2>
  <p>LockGuard Desk is an independent utility built for Pi Next Hackathon 2026 and is not affiliated with, endorsed by, or operated by Pi Core Team or SocialChain.</p>
  <h2>3. Simulation vs Live Data</h2>
  <p>All fault-injection events carry an explicit <code>SIMULATED REPLAY</code> label and are isolated from <code>LIVE MAINNET</code> data. Users are responsible for verifying critical blockchain activity directly on Pi BlockExplorer.</p>
  <h2>4. Acceptable Use</h2>
  <p>You agree to probe only Node hosts that you own or are authorized to monitor. In public preview mode, private, loopback, link-local, and non-global IPv4/IPv6 probe targets are automatically blocked.</p>
  <h2>5. Warranty Disclaimer</h2>
  <p>Provided "AS IS" under the MIT License without warranties of any kind. Always safeguard your wallet credentials offline and never paste passphrases into any website or utility.</p>
`;

export function createAppServer(customConfig = null, deps = {}) {
  const config = customConfig || loadConfig(process.env);
  const isPreview = config.isPreviewMode;

  // SoloHost uses a single persistent engine; Read-Only Preview isolates each visitor
  const soloEngine = !isPreview ? (deps.engine || new LockGuardEngine(config, deps)) : null;
  const sessionManager = isPreview ? new PreviewSessionManager(config, deps) : null;
  const rateLimiter = new IpRateLimiter({ limitPerMinute: config.rateLimitPerMin });

  const resolveEngine = (req, res) => {
    if (!isPreview) return soloEngine;
    return sessionManager.getOrCreate(req, res).engine;
  };

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // Healthcheck endpoint (exempt from rate limit and session allocation)
    if (method === 'GET' && pathname === '/healthz') {
      return sendJson(res, 200, {
        status: 'ok',
        service: 'lockguard-desk',
        version: APP_VERSION,
        commit: resolveBuildCommit(),
        previewMode: config.previewMode,
        horizonStatus: soloEngine ? soloEngine.horizon.getHealth().status : 'READY',
        activePreviewSessions: sessionManager ? sessionManager.size() : 0,
        uptimeSec: Math.round(process.uptime()),
      }, isPreview);
    }

    // Legal HTML endpoints
    if (method === 'GET' && pathname === '/privacy') {
      return sendText(res, 200, 'text/html; charset=utf-8', renderLegalHtml('Privacy Policy', PRIVACY_HTML), isPreview);
    }
    if (method === 'GET' && pathname === '/terms') {
      return sendText(res, 200, 'text/html; charset=utf-8', renderLegalHtml('Terms of Service', TERMS_HTML), isPreview);
    }

    // API endpoints
    if (pathname.startsWith('/api/')) {
      if (isPreview) {
        const rl = rateLimiter.check(getClientIp(req, config));
        if (!rl.allowed) {
          res.setHeader('Retry-After', String(rl.retryAfterSec));
          return sendJson(res, 429, {
            ok: false,
            code: 'RATE_LIMITED',
            message: `Preview rate limit exceeded. Retry in ${rl.retryAfterSec}s.`,
          }, isPreview);
        }
      }

      const engine = resolveEngine(req, res);

      try {
        // The watch list is saved, so another website must not be able to change it
        if (['/api/watch', '/api/unwatch'].includes(pathname) && req.headers['sec-fetch-site'] === 'cross-site') {
          return sendJson(res, 403, { ok: false, code: 'CROSS_SITE', message: 'Open LockGuard Desk directly to change watched wallets.' }, isPreview);
        }

        // Long poll: answers when a check finishes, so an open screen changes without a reload
        if (method === 'GET' && pathname === '/api/watch/status') {
          if (!isPreview) await engine.waitForRevision(parsedUrl.searchParams.get('since'), WATCH_STATUS_WAIT_MS);
          return sendJson(res, 200, { ok: true, watch: engine.getWatchStatus() }, isPreview);
        }

        if (method === 'POST' && pathname === '/api/unwatch') {
          const body = await readJsonBody(req);
          return sendJson(res, 200, { ok: true, ...engine.unwatchAccount(body.publicKey) }, isPreview);
        }

        if (method === 'GET' && pathname === '/api/state') {
          return sendJson(res, 200, { ok: true, ...engine.getDashboardState() }, isPreview);
        }

        if (method === 'POST' && pathname === '/api/watch') {
          const body = await readJsonBody(req);
          const state = await engine.watchAccount(body.publicKey, {
            persist: body.persist !== false,
            nodeTarget: body.nodeTarget || '',
            allowedRecipients: Array.isArray(body.allowedRecipients) ? body.allowedRecipients : undefined,
          });
          return sendJson(res, 200, { ok: true, ...state }, isPreview);
        }

        if (method === 'POST' && pathname === '/api/probe') {
          const body = await readJsonBody(req);
          const probe = await engine.probeNode(body.nodeTarget || '');
          return sendJson(res, 200, { ok: true, probe, state: engine.getDashboardState() }, isPreview);
        }

        if (method === 'POST' && pathname === '/api/mode') {
          const body = await readJsonBody(req);
          const requested = body.mode === 'SIMULATED_REPLAY' ? 'SIMULATED_REPLAY' : 'LIVE_MAINNET';
          if (requested === 'SIMULATED_REPLAY' && engine.replayLedger.count() === 0) {
            const state = await engine.triggerFaultReplay();
            return sendJson(res, 200, { ok: true, ...state }, isPreview);
          }
          engine.state.activeMode = requested;
          return sendJson(res, 200, { ok: true, ...engine.getDashboardState() }, isPreview);
        }

        if (method === 'POST' && pathname === '/api/replay/run') {
          const state = await engine.triggerFaultReplay();
          return sendJson(res, 200, { ok: true, ...state }, isPreview);
        }

        if (method === 'POST' && pathname === '/api/replay/tamper') {
          const body = await readJsonBody(req);
          const seq = body.seq !== undefined ? Number(body.seq) : null;
          const result = await engine.tamperReplayLedger(Number.isFinite(seq) ? seq : null);
          return sendJson(res, 200, { ok: true, ...result }, isPreview);
        }

        if (method === 'POST' && pathname === '/api/replay/reset') {
          const state = engine.resetReplay();
          return sendJson(res, 200, { ok: true, ...state }, isPreview);
        }

        if (method === 'GET' && pathname === '/api/ledger/verify') {
          const modeParam = parsedUrl.searchParams.get('mode') || engine.state.activeMode;
          const verification = engine.verifyLedger(modeParam);
          return sendJson(res, 200, { ok: verification.ok, mode: modeParam, verification }, isPreview);
        }

        if (method === 'GET' && pathname === '/api/ledger/export') {
          const format = parsedUrl.searchParams.get('format') === 'csv' ? 'csv' : 'json';
          const modeParam = parsedUrl.searchParams.get('mode') || engine.state.activeMode;
          const payload = engine.exportLedger(format, modeParam);
          const ext = format === 'csv' ? 'csv' : 'json';
          const mime = format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8';
          return sendText(res, 200, mime, payload, isPreview, {
            'Content-Disposition': `attachment; filename="lockguard-receipts-${modeParam.toLowerCase()}.${ext}"`,
          });
        }

        if ((method === 'GET' || method === 'POST') && pathname === '/api/webhook/preview') {
          const body = method === 'POST' ? await readJsonBody(req) : {};
          const source = method === 'POST'
            ? (body.source ?? parsedUrl.searchParams.get('source') ?? null)
            : (parsedUrl.searchParams.get('source') ?? null);
          const seqRaw = method === 'POST'
            ? (body.seq !== undefined ? body.seq : parsedUrl.searchParams.get('seq'))
            : parsedUrl.searchParams.get('seq');
          const preview = engine.getWebhookPreview({ source, seq: seqRaw });
          return sendJson(res, 200, { ok: true, ...preview }, isPreview);
        }

        return sendJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'API route not found.' }, isPreview);
      } catch (err) {
        const status = err?.status || (err?.degraded ? 503 : 500);
        return sendJson(res, status, {
          ok: false,
          code: err?.code || (err?.degraded ? 'HORIZON_DEGRADED' : 'INTERNAL_ERROR'),
          blockedSecret: Boolean(err?.blockedSecret),
          degraded: Boolean(err?.degraded),
          horizon: engine.horizon.getHealth(),
          message: err?.message || 'Unexpected error',
        }, isPreview);
      }
    }

    // Static file serving from public/
    if (method === 'GET' || method === 'HEAD') {
      const relPath = pathname === '/' ? '/index.html' : pathname;
      const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(PUBLIC_DIR, safePath);

      if (!filePath.startsWith(PUBLIC_DIR)) {
        return sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden', isPreview);
      }

      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath);
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const content = fs.readFileSync(filePath);
        setSecurityHeaders(res, isPreview);
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': content.length,
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
        });
        if (method === 'HEAD') return res.end();
        return res.end(content);
      }
    }

    return sendText(res, 404, 'text/plain; charset=utf-8', 'Not Found', isPreview);
  });

  const stop = () => {
    if (soloEngine) soloEngine.stop();
    if (sessionManager) sessionManager.stopAll();
  };

  return { server, engine: soloEngine, sessionManager, config, stop };
}

// Direct CLI entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { server, engine, config, stop } = createAppServer();
  if (engine) engine.startPolling();
  server.listen(config.port, config.host, () => {
    console.log(
      `LockGuard Desk listening on http://${config.host}:${config.port} (mode=${config.previewMode}, poll=${config.pollIntervalSec}s, trustProxy=${config.trustProxy})`
    );
  });

  const shutdown = () => {
    stop();
    server.close(() => process.exit(0));
    server.closeAllConnections(); // an open page keeps a request waiting and would hold up the exit
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
