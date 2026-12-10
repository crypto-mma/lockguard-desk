// Node :31400 TCP Reachability Probe with Dual-Mode SSRF Defense and Per-IP Rate Limiter.
// - In PREVIEW_MODE=read-only-stateless: blocks all private, loopback, link-local,
//   CGNAT, multicast, ULA, NAT64, IPv4-mapped/compatible/translated private, Teredo,
//   6to4 private, documentation, discard, benchmarking IPv4 & 128-bit IPv6 ranges,
//   and hostnames resolving to any blocked A/AAAA record (connecting directly to the
//   validated IP to prevent DNS rebinding).
// - In SoloHost local mode: allows local or configured host probing, supports
//   NODE_PROBE_ENABLED=false for non-hairpin NAT routers.

import net from 'node:net';
import dns from 'node:dns/promises';

/**
 * Parses an IPv4 dotted-quad string into a 32-bit unsigned integer, or null if invalid.
 */
export function parseIpv4ToUint32(ip) {
  if (typeof ip !== 'string') return null;
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    if (p.length > 1 && p.startsWith('0')) return null; // Reject octal-ambiguous forms
    const octet = Number(p);
    if (octet < 0 || octet > 255) return null;
    num = ((num << 8) | octet) >>> 0;
  }
  return num;
}

/**
 * Checks a 32-bit unsigned IPv4 address against all non-public/special-purpose ranges.
 */
export function isPrivateOrReservedIpv4Uint32(ipv4) {
  const a = (ipv4 >>> 24) & 0xff;
  const b = (ipv4 >>> 16) & 0xff;
  const c = (ipv4 >>> 8) & 0xff;

  if (a === 0) return true; // 0.0.0.0/8 (this network / unspecified)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT RFC6598)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24 (6to4 relay anycast)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved + broadcast
  return false;
}

/**
 * Canonical 128-bit IPv6 parser returning a BigInt (0n .. (1n << 128n) - 1n) or null.
 * Supports full 8-hextet expansion, `::` zero compression, embedded IPv4 dotted-quad
 * tails (e.g., `::ffff:127.0.0.1`), hex IPv4-mapped forms (`::ffff:7f00:1`), and strips
 * RFC 4007 zone IDs (`%eth0`, `%25eth0`).
 */
export function parseIpv6ToBigInt(rawIp) {
  if (typeof rawIp !== 'string') return null;
  let ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return null;

  // Strip optional zone ID (e.g., fe80::1%en0)
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }
  if (!ip || !ip.includes(':')) return null;

  // Reject more than one '::' compression marker or ':::'
  if (ip.includes(':::')) return null;
  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSegmentList = (part) => {
    if (!part) return [];
    const tokens = part.split(':');
    const hextets = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!tok) return null;
      if (tok.includes('.')) {
        // Embedded IPv4 dotted-quad is only legal as the final segment
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4ToUint32(tok);
        if (v4 === null) return null;
        hextets.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        hextets.push(Number.parseInt(tok, 16));
      }
    }
    return hextets;
  };

  let fullHextets;
  if (doubleColonParts.length === 2) {
    // Embedded IPv4 cannot appear on the left side of '::'
    if (doubleColonParts[0].includes('.')) return null;
    const left = parseSegmentList(doubleColonParts[0]);
    const right = parseSegmentList(doubleColonParts[1]);
    if (left === null || right === null) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    fullHextets = [...left, ...new Array(missing).fill(0), ...right];
  } else {
    const parsed = parseSegmentList(doubleColonParts[0]);
    if (parsed === null || parsed.length !== 8) return null;
    fullHextets = parsed;
  }

  let value = 0n;
  for (const h of fullHextets) {
    value = (value << 16n) | BigInt(h);
  }
  return value;
}

function ipv6InCidr(addr, prefixHex, prefixLen) {
  const shift = BigInt(128 - prefixLen);
  return (addr >> shift) === (prefixHex >> shift);
}

const IPV6_BLOCKED_CIDRS = [
  // Unspecified ::/128 and Loopback ::1/128
  [0x00000000000000000000000000000000n, 128],
  [0x00000000000000000000000000000001n, 128],
  // IPv4-compatible legacy ::/96
  [0x00000000000000000000000000000000n, 96],
  // IPv4-translated ::ffff:0:0:0/96 (0:0:0:0:ffff:0::/96)
  [0x0000000000000000ffff000000000000n, 96],
  // NAT64 well-known 64:ff9b::/96 and local-use 64:ff9b:1::/48
  [0x0064ff9b000000000000000000000000n, 96],
  [0x0064ff9b000100000000000000000000n, 48],
  // Discard-only 100::/64
  [0x01000000000000000000000000000000n, 64],
  // Teredo 2001::/32
  [0x20010000000000000000000000000000n, 32],
  // Benchmarking 2001:2::/48
  [0x20010002000000000000000000000000n, 48],
  // ORCHID / ORCHIDv2 2001:10::/28 and 2001:20::/28
  [0x20010010000000000000000000000000n, 28],
  [0x20010020000000000000000000000000n, 28],
  // Documentation 2001:db8::/32
  [0x20010db8000000000000000000000000n, 32],
  // Unique Local Addresses (ULA) fc00::/7
  [0xfc000000000000000000000000000000n, 7],
  // Link-local fe80::/10
  [0xfe800000000000000000000000000000n, 10],
  // Site-local (deprecated) fec0::/10
  [0xfec00000000000000000000000000000n, 10],
  // Multicast ff00::/8
  [0xff000000000000000000000000000000n, 8],
];

const IPV6_V4_MAPPED_PREFIX = 0x00000000000000000000ffff00000000n;
const IPV6_6TO4_PREFIX = 0x20020000000000000000000000000000n;
const IPV6_GLOBAL_UNICAST_PREFIX = 0x20000000000000000000000000000000n;

/**
 * Returns true if an IPv4 or IPv6 literal is private, loopback, link-local, or non-global.
 * Fails closed (returns true) for malformed or unparseable IP strings.
 */
export function isPrivateOrReservedIp(rawIp) {
  if (typeof rawIp !== 'string') return true;
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  const ipv4 = parseIpv4ToUint32(ip);
  if (ipv4 !== null) {
    return isPrivateOrReservedIpv4Uint32(ipv4);
  }

  const ipv6 = parseIpv6ToBigInt(ip);
  if (ipv6 !== null) {
    // IPv4-mapped ::ffff:0:0/96: extract lower 32 bits and validate via full IPv4 guard
    if (ipv6InCidr(ipv6, IPV6_V4_MAPPED_PREFIX, 96)) {
      const embeddedV4 = Number(ipv6 & 0xffffffffn);
      return isPrivateOrReservedIpv4Uint32(embeddedV4);
    }

    // 6to4 2002::/16: extract embedded IPv4 (bits 16..47) and block if private/reserved
    if (ipv6InCidr(ipv6, IPV6_6TO4_PREFIX, 16)) {
      const embeddedV4 = Number((ipv6 >> 80n) & 0xffffffffn);
      if (isPrivateOrReservedIpv4Uint32(embeddedV4)) return true;
    }

    for (const [prefix, len] of IPV6_BLOCKED_CIDRS) {
      if (ipv6InCidr(ipv6, prefix, len)) return true;
    }

    // Allow only IANA Global Unicast 2000::/3 (fail closed on all other unallocated ranges)
    if (!ipv6InCidr(ipv6, IPV6_GLOBAL_UNICAST_PREFIX, 3)) {
      return true;
    }

    return false;
  }

  return true;
}

/**
 * Parses a "host", "host:port", "[ipv6]:port", or bare IPv6 literal safely.
 */
export function parseHostPort(input, defaultPort = 31400) {
  const raw = String(input || '').trim();
  if (!raw) return { host: '', port: defaultPort };

  const cleaned = raw.replace(/^[a-zA-Z]+:\/\//, '').split('/')[0];

  if (cleaned.startsWith('[')) {
    const close = cleaned.indexOf(']');
    if (close !== -1) {
      const host = cleaned.slice(1, close).trim();
      const rest = cleaned.slice(close + 1);
      const port = rest.startsWith(':') ? Number.parseInt(rest.slice(1), 10) : defaultPort;
      return { host, port: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : defaultPort };
    }
  }

  // Bare IPv6 literal (contains >= 2 colons, e.g., "::1" or "0:0:0:0:0:0:0:1" or "::ffff:7f00:1")
  const firstColon = cleaned.indexOf(':');
  const lastColon = cleaned.lastIndexOf(':');
  if (firstColon !== -1 && firstColon !== lastColon) {
    return { host: cleaned, port: defaultPort };
  }

  if (lastColon > 0) {
    const host = cleaned.slice(0, lastColon).trim();
    const port = Number.parseInt(cleaned.slice(lastColon + 1), 10);
    return { host, port: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : defaultPort };
  }

  return { host: cleaned, port: defaultPort };
}

/**
 * Validates whether a host is permitted under preview SSRF policy.
 * Resolves DNS (all A and AAAA records) and validates EVERY returned address through
 * the canonical IPv4 and 128-bit IPv6 guard, returning the validated IP for direct connect.
 */
export async function validateProbeTarget(host, { isPreviewMode = false, lookupFn = null } = {}) {
  const cleanHost = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!cleanHost) {
    return { allowed: false, code: 'NO_HOST', message: 'No Node host configured.' };
  }

  // Strip optional zone ID for syntax check
  const hostNoZone = cleanHost.split('%')[0];
  if (!/^[a-z0-9.\-:]+$/.test(hostNoZone) || cleanHost.length > 253) {
    return { allowed: false, code: 'INVALID_HOST', message: 'Invalid Node host syntax.' };
  }

  const isIpLiteral =
    parseIpv4ToUint32(hostNoZone) !== null ||
    parseIpv6ToBigInt(cleanHost) !== null ||
    net.isIP(hostNoZone) !== 0;

  if (!isPreviewMode) {
    return { allowed: true, host: cleanHost, resolvedIp: isIpLiteral ? hostNoZone : null };
  }

  // Preview mode SSRF guard
  if (
    hostNoZone === 'localhost' ||
    hostNoZone.endsWith('.localhost') ||
    hostNoZone.endsWith('.local') ||
    hostNoZone.endsWith('.internal')
  ) {
    return {
      allowed: false,
      code: 'SSRF_BLOCKED',
      message: 'Blocked in Read-Only Preview mode: loopback and internal hostnames are forbidden (SSRF protection).',
    };
  }

  if (isIpLiteral) {
    if (isPrivateOrReservedIp(cleanHost)) {
      return {
        allowed: false,
        code: 'SSRF_BLOCKED',
        message: `Blocked in Read-Only Preview mode: ${cleanHost} is a private, loopback, link-local, or reserved IP (SSRF protection).`,
      };
    }
    return { allowed: true, host: cleanHost, resolvedIp: hostNoZone };
  }

  // Reject suspicious numeric-only / hex-encoded IPv4 shorthands (e.g., 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(hostNoZone)) {
    return {
      allowed: false,
      code: 'SSRF_BLOCKED',
      message: 'Blocked in Read-Only Preview mode: numeric IP shorthands are forbidden (SSRF protection).',
    };
  }

  const resolve = lookupFn || ((h) => dns.lookup(h, { all: true }));
  let addresses;
  try {
    addresses = await resolve(hostNoZone);
  } catch (err) {
    return {
      allowed: false,
      code: 'DNS_FAILED',
      message: `DNS resolution failed for ${hostNoZone}: ${err?.code || err?.message || 'unknown error'}`,
    };
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    return { allowed: false, code: 'DNS_EMPTY', message: `No DNS records found for ${hostNoZone}.` };
  }

  for (const entry of addresses) {
    const ip = typeof entry === 'string' ? entry : entry.address;
    if (isPrivateOrReservedIp(ip)) {
      return {
        allowed: false,
        code: 'SSRF_BLOCKED_DNS',
        message: `Blocked in Read-Only Preview mode: ${hostNoZone} resolved to private/reserved IP ${ip} (SSRF protection).`,
      };
    }
  }

  const firstIp = typeof addresses[0] === 'string' ? addresses[0] : addresses[0].address;
  return { allowed: true, host: hostNoZone, resolvedIp: firstIp };
}

/**
 * Executes a non-destructive TCP handshake probe to host:port (default 31400).
 * Always connects directly to the validated resolved IP to prevent DNS rebinding.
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
      status: validation.code === 'NO_HOST' ? (isPreviewMode ? 'READY_SSRF_GUARDED' : 'UNCONFIGURED') : 'BLOCKED',
      reachable: null,
      host: host || '',
      port,
      latencyMs: null,
      checkedAt,
      code: validation.code,
      message: validation.code === 'NO_HOST' && isPreviewMode
        ? 'Enter a public Node Host :31400 above to probe (RFC1918/loopback/IPv6 private ranges blocked).'
        : validation.message,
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
 * Sliding-window per-IP rate limiter for preview API endpoints.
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
