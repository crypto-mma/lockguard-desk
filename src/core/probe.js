// Node :31400 TCP Reachability Probe with Dual-Mode SSRF Defense and Per-IP Rate Limiter.
// - In PREVIEW_MODE=read-only-stateless: blocks RFC1918, loopback, link-local,
//   unique-local IPv6, multicast, and hostnames resolving to any private IP.
// - In SoloHost local mode: allows local or configured host probing, supports
//   NODE_PROBE_ENABLED=false for non-hairpin NAT routers.

import net from 'node:net';
import dns from 'node:dns/promises';

/**
 * Parses an IPv4 address into a 32-bit unsigned integer, or returns null if invalid.
 */
function parseIpv4(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const octet = Number(p);
    if (octet < 0 || octet > 255) return null;
    num = ((num << 8) | octet) >>> 0;
  }
  return num;
}

/**
 * Returns true if an IPv4 or IPv6 literal is private, loopback, link-local, or reserved.
 */
export function isPrivateOrReservedIp(rawIp) {
  if (typeof rawIp !== 'string') return true;
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 ::ffff:a.b.c.d
  const mappedMatch = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappedMatch) {
    return isPrivateOrReservedIp(mappedMatch[1]);
  }

  const ipv4 = parseIpv4(ip);
  if (ipv4 !== null) {
    const a = (ipv4 >>> 24) & 0xff;
    const b = (ipv4 >>> 16) & 0xff;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  // IPv6 checks
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true; // Unspecified / loopback
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique local fc00::/7
    if (/^fe[89ab]/.test(ip)) return true; // Link-local fe80::/10
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

/**
 * Parses a "host" or "host:port" string safely.
 */
export function parseHostPort(input, defaultPort = 31400) {
  const raw = String(input || '').trim();
  if (!raw) return { host: '', port: defaultPort };

  // Strip scheme if user pasted http:// or tcp://
  const cleaned = raw.replace(/^[a-zA-Z]+:\/\//, '').split('/')[0];

  if (cleaned.startsWith('[')) {
    const close = cleaned.indexOf(']');
    if (close !== -1) {
      const host = cleaned.slice(1, close);
      const rest = cleaned.slice(close + 1);
      const port = rest.startsWith(':') ? Number.parseInt(rest.slice(1), 10) : defaultPort;
      return { host, port: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : defaultPort };
    }
  }

  const colonIdx = cleaned.lastIndexOf(':');
  if (colonIdx > 0 && cleaned.indexOf(':') === colonIdx) {
    const host = cleaned.slice(0, colonIdx).trim();
    const port = Number.parseInt(cleaned.slice(colonIdx + 1), 10);
    return { host, port: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : defaultPort };
  }

  return { host: cleaned, port: defaultPort };
}

/**
 * Validates whether a host is permitted under preview SSRF policy.
 * Resolves DNS and checks EVERY returned A/AAAA record.
 */
export async function validateProbeTarget(host, { isPreviewMode = false, lookupFn = null } = {}) {
  const cleanHost = String(host || '').trim().toLowerCase();
  if (!cleanHost) {
    return { allowed: false, code: 'NO_HOST', message: 'No Node host configured.' };
  }

  // Basic hostname / IP character check
  if (!/^[a-z0-9.\-:[\]]+$/.test(cleanHost) || cleanHost.length > 253) {
    return { allowed: false, code: 'INVALID_HOST', message: 'Invalid Node host syntax.' };
  }

  if (!isPreviewMode) {
    return { allowed: true, host: cleanHost, resolvedIp: net.isIP(cleanHost) ? cleanHost : null };
  }

  // Preview mode SSRF guard
  if (
    cleanHost === 'localhost' ||
    cleanHost.endsWith('.localhost') ||
    cleanHost.endsWith('.local') ||
    cleanHost.endsWith('.internal')
  ) {
    return {
      allowed: false,
      code: 'SSRF_BLOCKED',
      message: 'Blocked locally in Read-Only Preview mode: loopback and internal hostnames are forbidden (SSRF protection).',
    };
  }

  if (net.isIP(cleanHost)) {
    if (isPrivateOrReservedIp(cleanHost)) {
      return {
        allowed: false,
        code: 'SSRF_BLOCKED',
        message: `Blocked in Read-Only Preview mode: ${cleanHost} is a private, loopback, or link-local IP (SSRF protection).`,
      };
    }
    return { allowed: true, host: cleanHost, resolvedIp: cleanHost };
  }

  const resolve = lookupFn || ((h) => dns.lookup(h, { all: true }));
  let addresses;
  try {
    addresses = await resolve(cleanHost);
  } catch (err) {
    return {
      allowed: false,
      code: 'DNS_FAILED',
      message: `DNS resolution failed for ${cleanHost}: ${err?.code || err?.message || 'unknown error'}`,
    };
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    return { allowed: false, code: 'DNS_EMPTY', message: `No DNS records found for ${cleanHost}.` };
  }

  for (const entry of addresses) {
    const ip = typeof entry === 'string' ? entry : entry.address;
    if (isPrivateOrReservedIp(ip)) {
      return {
        allowed: false,
        code: 'SSRF_BLOCKED_DNS',
        message: `Blocked in Read-Only Preview mode: ${cleanHost} resolved to private/reserved IP ${ip} (SSRF protection).`,
      };
    }
  }

  const firstIp = typeof addresses[0] === 'string' ? addresses[0] : addresses[0].address;
  return { allowed: true, host: cleanHost, resolvedIp: firstIp };
}

/**
 * Executes a non-destructive TCP handshake probe to host:port (default 31400).
 */
export async function probeNodeTcp({
  host,
  port = 31400,
  timeoutMs = 2500,
  isPreviewMode = false,
  enabled = true,
  lookupFn = null,
} = {}) {
  const checkedAt = new Date().toISOString();

  if (!enabled) {
    return {
      status: 'DISABLED',
      reachable: null,
      host: host || '',
      port,
      latencyMs: null,
      checkedAt,
      message: 'Node :31400 probe disabled (recommended for non-hairpin NAT routers when probing public IP locally).',
    };
  }

  const validation = await validateProbeTarget(host, { isPreviewMode, lookupFn });
  if (!validation.allowed) {
    return {
      status: validation.code === 'NO_HOST' ? 'UNCONFIGURED' : 'BLOCKED',
      reachable: null,
      host: host || '',
      port,
      latencyMs: null,
      checkedAt,
      code: validation.code,
      message: validation.message,
    };
  }

  const connectHost = validation.resolvedIp || validation.host;
  const started = performance.now();

  return new Promise((resolve) => {
    let settled = false;
    const socket = net.createConnection({ host: connectHost, port });

    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);

    socket.on('connect', () => {
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      finish({
        status: 'REACHABLE',
        reachable: true,
        host: validation.host,
        port,
        latencyMs,
        checkedAt,
        message: `TCP :${port} handshake succeeded in ${latencyMs}ms.`,
      });
    });

    socket.on('timeout', () => {
      finish({
        status: 'UNREACHABLE',
        reachable: false,
        host: validation.host,
        port,
        latencyMs: null,
        checkedAt,
        code: 'TIMEOUT',
        message: `TCP :${port} probe timed out after ${timeoutMs}ms.`,
      });
    });

    socket.on('error', (err) => {
      finish({
        status: 'UNREACHABLE',
        reachable: false,
        host: validation.host,
        port,
        latencyMs: null,
        checkedAt,
        code: err?.code || 'TCP_ERROR',
        message: `TCP :${port} unreachable (${err?.code || err?.message || 'connection failed'}).`,
      });
    });
  });
}

/**
 * Simple sliding-window per-IP rate limiter for preview API endpoints.
 */
export class IpRateLimiter {
  constructor({ limitPerMinute = 60, windowMs = 60000 } = {}) {
    this.limit = limitPerMinute;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  check(ip, nowMs = Date.now()) {
    const key = String(ip || 'unknown');
    const cutoff = nowMs - this.windowMs;
    let stamps = this.buckets.get(key);
    if (!stamps) {
      stamps = [];
      this.buckets.set(key, stamps);
    }
    while (stamps.length > 0 && stamps[0] <= cutoff) {
      stamps.shift();
    }
    if (stamps.length >= this.limit) {
      const retryAfterSec = Math.max(1, Math.ceil((stamps[0] + this.windowMs - nowMs) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    stamps.push(nowMs);
    // Keep memory bounded
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.length === 0 || v[v.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }
    return { allowed: true, remaining: this.limit - stamps.length, retryAfterSec: 0 };
  }
}
