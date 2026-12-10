// LockGuard Desk HTTP Server (Node 22 built-in node:http, zero external dependencies).
// Serves REST API (/api/*), health check (/healthz), legal pages (/privacy, /terms),
// and static SPA assets (public/) on PORT (default 8080).

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { LockGuardEngine } from './core/engine.js';
import { IpRateLimiter } from './core/probe.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const MAX_BODY_BYTES = 32 * 1024;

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

function setSecurityHeaders(res) {
  // Permissive loopback framing for Pi Desktop SoloHost embedding; never send X-Frame-Options: DENY
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self' http://127.0.0.1:* http://localhost:*; base-uri 'self'; form-action 'self'"
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  setSecurityHeaders(res);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendText(res, status, contentType, text, extraHeaders = {}) {
  setSecurityHeaders(res);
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

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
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
    <li><strong>Read-Only Preview Mode (<code>PREVIEW_MODE=read-only-stateless</code>):</strong> Stateless in-memory operation. Zero bytes are persisted to server disk. Per-IP rate limiting and SSRF protections apply.</li>
    <li><strong>SoloHost Local Mode (<code>PREVIEW_MODE=solohost</code>):</strong> Receipts are stored exclusively inside your own local Docker named volume (<code>lockguard_data:/data/lockguard.db</code>). No telemetry or analytics leave your machine unless you explicitly configure <code>WEBHOOK_URL</code>.</li>
  </ul>
  <h2>4. No Tracking or Third-Party Analytics</h2>
  <p>LockGuard Desk uses no cookies, no user accounts, no advertising trackers, and no third-party analytics SDKs.</p>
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
  <p>You agree to probe only Node hosts that you own or are authorized to monitor. In public preview mode, private, loopback, and link-local probe targets are automatically blocked.</p>
  <h2>5. Warranty Disclaimer</h2>
  <p>Provided "AS IS" under the MIT License without warranties of any kind. Always safeguard your wallet credentials offline and never paste passphrases into any website or utility.</p>
`;

export function createAppServer(customConfig = null, deps = {}) {
  const config = customConfig || loadConfig(process.env);
  const engine = deps.engine || new LockGuardEngine(config, deps);
  const rateLimiter = new IpRateLimiter({ limitPerMinute: config.rateLimitPerMin });

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // Healthcheck endpoint (exempt from rate limit)
    if (method === 'GET' && pathname === '/healthz') {
      return sendJson(res, 200, {
        status: 'ok',
        service: 'lockguard-desk',
        version: '1.0.0',
        previewMode: config.previewMode,
        horizonStatus: engine.horizon.getHealth().status,
        uptimeSec: Math.round(process.uptime()),
      });
    }

    // Legal HTML endpoints
    if (method === 'GET' && pathname === '/privacy') {
      return sendText(res, 200, 'text/html; charset=utf-8', renderLegalHtml('Privacy Policy', PRIVACY_HTML));
    }
    if (method === 'GET' && pathname === '/terms') {
      return sendText(res, 200, 'text/html; charset=utf-8', renderLegalHtml('Terms of Service', TERMS_HTML));
    }

    // API endpoints
    if (pathname.startsWith('/api/')) {
      if (config.isPreviewMode) {
        const rl = rateLimiter.check(getClientIp(req));
        if (!rl.allowed) {
          res.setHeader('Retry-After', String(rl.retryAfterSec));
          return sendJson(res, 429, {
            ok: false,
            code: 'RATE_LIMITED',
            message: `Preview rate limit exceeded. Retry in ${rl.retryAfterSec}s.`,
          });
        }
      }

      try {
        if (method === 'GET' && pathname === '/api/state') {
          return sendJson(res, 200, { ok: true, ...engine.getDashboardState() });
        }

        if (method === 'POST' && pathname === '/api/watch') {
          const body = await readJsonBody(req);
          const state = await engine.watchAccount(body.publicKey, {
            nodeTarget: body.nodeTarget || '',
            allowedRecipients: Array.isArray(body.allowedRecipients) ? body.allowedRecipients : undefined,
          });
          return sendJson(res, 200, { ok: true, ...state });
        }

        if (method === 'POST' && pathname === '/api/probe') {
          const body = await readJsonBody(req);
          const probe = await engine.probeNode(body.nodeTarget || '');
          return sendJson(res, 200, { ok: true, probe, state: engine.getDashboardState() });
        }

        if (method === 'POST' && pathname === '/api/mode') {
          const body = await readJsonBody(req);
          const requested = body.mode === 'SIMULATED_REPLAY' ? 'SIMULATED_REPLAY' : 'LIVE_MAINNET';
          if (requested === 'SIMULATED_REPLAY' && engine.replayLedger.count() === 0) {
            const state = await engine.triggerFaultReplay();
            return sendJson(res, 200, { ok: true, ...state });
          }
          engine.state.activeMode = requested;
          return sendJson(res, 200, { ok: true, ...engine.getDashboardState() });
        }

        if (method === 'POST' && pathname === '/api/replay/run') {
          const state = await engine.triggerFaultReplay();
          return sendJson(res, 200, { ok: true, ...state });
        }

        if (method === 'POST' && pathname === '/api/replay/tamper') {
          const body = await readJsonBody(req);
          const seq = body.seq !== undefined ? Number(body.seq) : null;
          const result = await engine.tamperReplayLedger(Number.isFinite(seq) ? seq : null);
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (method === 'POST' && pathname === '/api/replay/reset') {
          const state = engine.resetReplay();
          return sendJson(res, 200, { ok: true, ...state });
        }

        if (method === 'GET' && pathname === '/api/ledger/verify') {
          const modeParam = parsedUrl.searchParams.get('mode') || engine.state.activeMode;
          const verification = engine.verifyLedger(modeParam);
          return sendJson(res, 200, { ok: verification.ok, mode: modeParam, verification });
        }

        if (method === 'GET' && pathname === '/api/ledger/export') {
          const format = parsedUrl.searchParams.get('format') === 'csv' ? 'csv' : 'json';
          const modeParam = parsedUrl.searchParams.get('mode') || engine.state.activeMode;
          const payload = engine.exportLedger(format, modeParam);
          const ext = format === 'csv' ? 'csv' : 'json';
          const mime = format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8';
          return sendText(res, 200, mime, payload, {
            'Content-Disposition': `attachment; filename="lockguard-receipts-${modeParam.toLowerCase()}.${ext}"`,
          });
        }

        return sendJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'API route not found.' });
      } catch (err) {
        const status = err?.status || (err?.degraded ? 503 : 500);
        return sendJson(res, status, {
          ok: false,
          code: err?.code || (err?.degraded ? 'HORIZON_DEGRADED' : 'INTERNAL_ERROR'),
          blockedSecret: Boolean(err?.blockedSecret),
          degraded: Boolean(err?.degraded),
          horizon: engine.horizon.getHealth(),
          message: err?.message || 'Unexpected error',
        });
      }
    }

    // Static file serving from public/
    if (method === 'GET' || method === 'HEAD') {
      const relPath = pathname === '/' ? '/index.html' : pathname;
      const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(PUBLIC_DIR, safePath);

      if (!filePath.startsWith(PUBLIC_DIR)) {
        return sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden');
      }

      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath);
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const content = fs.readFileSync(filePath);
        setSecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': content.length,
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
        });
        if (method === 'HEAD') return res.end();
        return res.end(content);
      }
    }

    return sendText(res, 404, 'text/plain; charset=utf-8', 'Not Found');
  });

  return { server, engine, config };
}

// Direct CLI entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { server, engine, config } = createAppServer();
  engine.startPolling();
  server.listen(config.port, config.host, () => {
    console.log(
      `LockGuard Desk listening on http://${config.host}:${config.port} (mode=${config.previewMode}, poll=${config.pollIntervalSec}s)`
    );
  });

  const shutdown = () => {
    engine.stop();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
