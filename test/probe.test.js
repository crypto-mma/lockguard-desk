import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { IpRateLimiter, isPrivateOrReservedIp, parseHostPort, probeNodeTcp, validateProbeTarget } from '../src/core/probe.js';

test('isPrivateOrReservedIp blocks RFC1918, loopback, link-local, and IPv6 private ranges', () => {
  const blocked = [
    '127.0.0.1',
    '127.0.0.53',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    'fe80::1',
    'fc00::1',
    '::ffff:127.0.0.1',
    '::ffff:192.168.0.5',
  ];
  for (const ip of blocked) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
  }

  const allowed = ['1.1.1.1', '8.8.8.8', '93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946'];
  for (const ip of allowed) {
    assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be allowed`);
  }
});

test('validateProbeTarget blocks localhost, RFC1918, and private DNS resolution in preview mode', async () => {
  const rLocal = await validateProbeTarget('localhost', { isPreviewMode: true });
  assert.equal(rLocal.allowed, false);
  assert.equal(rLocal.code, 'SSRF_BLOCKED');

  const rLoopback = await validateProbeTarget('127.0.0.1', { isPreviewMode: true });
  assert.equal(rLoopback.allowed, false);
  assert.equal(rLoopback.code, 'SSRF_BLOCKED');

  const rPrivateDns = await validateProbeTarget('evil-rebind.example.com', {
    isPreviewMode: true,
    lookupFn: async () => [{ address: '10.0.0.42', family: 4 }],
  });
  assert.equal(rPrivateDns.allowed, false);
  assert.equal(rPrivateDns.code, 'SSRF_BLOCKED_DNS');

  const rPublicDns = await validateProbeTarget('node.example.com', {
    isPreviewMode: true,
    lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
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

    const disabledProbe = await probeNodeTcp({ host: '127.0.0.1', port, isPreviewMode: false, enabled: false });
    assert.equal(disabledProbe.status, 'DISABLED');
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('parseHostPort and IpRateLimiter enforce limits', () => {
  assert.deepEqual(parseHostPort('node.example.com:31400'), { host: 'node.example.com', port: 31400 });
  assert.deepEqual(parseHostPort('node.example.com', 31400), { host: 'node.example.com', port: 31400 });

  const rl = new IpRateLimiter({ limitPerMinute: 2, windowMs: 60000 });
  assert.equal(rl.check('1.2.3.4', 1000).allowed, true);
  assert.equal(rl.check('1.2.3.4', 1001).allowed, true);
  assert.equal(rl.check('1.2.3.4', 1002).allowed, false);
  assert.equal(rl.check('5.6.7.8', 1002).allowed, true);
});
