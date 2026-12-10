import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {
  IpRateLimiter,
  isPrivateOrReservedIp,
  parseHostPort,
  parseIpv6ToBigInt,
  probeNodeTcp,
  validateProbeTarget,
} from '../src/core/probe.js';

test('isPrivateOrReservedIp blocks IPv4 private/loopback/link-local and ALL non-global 128-bit IPv6 SSRF forms', () => {
  const blocked = [
    // IPv4
    '127.0.0.1',
    '127.0.0.53',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    // IPv6 loopback / unspecified / expanded forms
    '::1',
    '::',
    '0:0:0:0:0:0:0:1',
    '0000:0000:0000:0000:0000:0000:0000:0001',
    '0:0:0:0:0:0:0:0',
    // IPv4-mapped (dotted-quad & hex forms)
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:192.168.0.5',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    '::ffff:0a00:0001',
    '::ffff:c0a8:0101',
    '::ffff:ac10:0001',
    '::ffff:0000:0000',
    '0:0:0:0:0:ffff:7f00:1',
    // IPv4-compatible / IPv4-translated / NAT64
    '::127.0.0.1',
    '::ffff:0:127.0.0.1',
    '64:ff9b::7f00:1',
    '64:ff9b:1::1',
    // ULA, link-local (including zone ID), site-local, multicast
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'fe80::1%en0',
    'fec0::1',
    'ff02::1',
    // Documentation, discard, benchmarking, Teredo, 6to4 private
    '2001:db8::1',
    '100::1',
    '2001:2::1',
    '2001::1',
    '2002:7f00:0001::1',
    '2002:0a00:0001::1',
  ];
  for (const ip of blocked) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
  }

  const allowed = [
    '1.1.1.1',
    '8.8.8.8',
    '93.184.216.34',
    '2606:2800:220:1:248:1893:25c8:1946',
    '2606:4700:4700::1111',
  ];
  for (const ip of allowed) {
    assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be allowed`);
  }
});

test('parseIpv6ToBigInt and parseHostPort handle bracketed and bare IPv6 forms cleanly', () => {
  assert.equal(parseIpv6ToBigInt('0:0:0:0:0:0:0:1'), 1n);
  assert.equal(parseIpv6ToBigInt('::1'), 1n);
  assert.equal(parseIpv6ToBigInt('::ffff:7f00:1'), parseIpv6ToBigInt('::ffff:127.0.0.1'));

  assert.deepEqual(parseHostPort('[::ffff:7f00:1]:31400'), { host: '::ffff:7f00:1', port: 31400 });
  assert.deepEqual(parseHostPort('0:0:0:0:0:0:0:1', 31400), { host: '0:0:0:0:0:0:0:1', port: 31400 });
  assert.deepEqual(parseHostPort('node.example.com:31400'), { host: 'node.example.com', port: 31400 });
  assert.deepEqual(parseHostPort('node.example.com', 31400), { host: 'node.example.com', port: 31400 });
});

test('validateProbeTarget blocks IPv6 SSRF literals, bracketed IPv6:port, and private AAAA DNS records', async () => {
  const ssrfTargets = [
    'localhost',
    '127.0.0.1',
    '0:0:0:0:0:0:0:1',
    '::1',
    '::',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '64:ff9b::7f00:1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    parseHostPort('[::ffff:7f00:1]:31400').host,
  ];

  for (const target of ssrfTargets) {
    const r = await validateProbeTarget(target, { isPreviewMode: true });
    assert.equal(r.allowed, false, `Expected ${target} to be blocked`);
    assert.equal(r.code, 'SSRF_BLOCKED', `Expected SSRF_BLOCKED for ${target}`);
  }

  // DNS returning public A + private AAAA must be blocked (validates EVERY record)
  const rPrivateAaaa = await validateProbeTarget('dualstack-evil.example.com', {
    isPreviewMode: true,
    lookupFn: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '::ffff:7f00:1', family: 6 },
    ],
  });
  assert.equal(rPrivateAaaa.allowed, false);
  assert.equal(rPrivateAaaa.code, 'SSRF_BLOCKED_DNS');

  const rPublicDns = await validateProbeTarget('node.example.com', {
    isPreviewMode: true,
    lookupFn: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
    ],
  });
  assert.equal(rPublicDns.allowed, true);
  assert.equal(rPublicDns.resolvedIp, '93.184.216.34');
});

test('probeNodeTcp connects to local TCP listener in SoloHost mode and blocks in preview mode', async () => {
  const srv = net.createServer((sock) => sock.end());
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const { port } = srv.address();

  try {
    const okProbe = await probeNodeTcp({ host: '127.0.0.1', port, isPreviewMode: false, enabled: true });
    assert.equal(okProbe.status, 'REACHABLE');
    assert.equal(okProbe.reachable, true);
    assert.ok(okProbe.latencyMs >= 1);

    const blockedProbe = await probeNodeTcp({ host: '127.0.0.1', port, isPreviewMode: true, enabled: true });
    assert.equal(blockedProbe.status, 'BLOCKED');
    assert.equal(blockedProbe.code, 'SSRF_BLOCKED');

    const blockedV6 = await probeNodeTcp({ host: '::ffff:7f00:1', port, isPreviewMode: true, enabled: true });
    assert.equal(blockedV6.status, 'BLOCKED');
    assert.equal(blockedV6.code, 'SSRF_BLOCKED');

    const disabledProbe = await probeNodeTcp({ host: '127.0.0.1', port, isPreviewMode: false, enabled: false });
    assert.equal(disabledProbe.status, 'DISABLED');
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('IpRateLimiter enforces sliding window limits', () => {
  const rl = new IpRateLimiter({ limitPerMinute: 2, windowMs: 60000 });
  assert.equal(rl.check('1.2.3.4', 1000).allowed, true);
  assert.equal(rl.check('1.2.3.4', 1001).allowed, true);
  assert.equal(rl.check('1.2.3.4', 1002).allowed, false);
  assert.equal(rl.check('5.6.7.8', 1002).allowed, true);
});
