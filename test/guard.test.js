import test from 'node:test';
import assert from 'node:assert/strict';
import {
  crc16Xmodem,
  detectSecretMaterial,
  encodeStrKey,
  sanitizeForLog,
  validatePublicKey,
} from '../src/core/guard.js';
import { SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';

test('validatePublicKey accepts verified Pi Mainnet G... public key', () => {
  const res = validatePublicKey(SAMPLE_MAINNET_PUBLIC_KEY);
  assert.equal(res.ok, true);
  assert.equal(res.blockedSecret, false);
  assert.equal(res.publicKey, SAMPLE_MAINNET_PUBLIC_KEY);
});

test('validatePublicKey accepts freshly CRC16-XMODEM encoded Ed25519 G... key', () => {
  const raw = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) raw[i] = (i * 7 + 13) & 0xff;
  const gKey = encodeStrKey(6 << 3, raw);
  assert.equal(gKey.length, 56);
  assert.equal(gKey[0], 'G');
  const res = validatePublicKey(gKey);
  assert.equal(res.ok, true);
  assert.equal(res.publicKey, gKey);
});

test('validatePublicKey rejects 1-char checksum typo on G... key', () => {
  const last = SAMPLE_MAINNET_PUBLIC_KEY.at(-1);
  const mutated = SAMPLE_MAINNET_PUBLIC_KEY.slice(0, -1) + (last === 'A' ? 'B' : 'A');
  const res = validatePublicKey(mutated);
  assert.equal(res.ok, false);
  assert.equal(res.blockedSecret, false);
  assert.equal(res.code, 'CHECKSUM_MISMATCH');
});

test('validatePublicKey blocks S... Ed25519 secret seed', () => {
  const raw = new Uint8Array(32).fill(42);
  const sKey = encodeStrKey(18 << 3, raw);
  assert.equal(sKey[0], 'S');
  const res = validatePublicKey(sKey);
  assert.equal(res.ok, false);
  assert.equal(res.blockedSecret, true);
  assert.equal(res.code, 'SECRET_SEED_S_KEY');
});

test('detectSecretMaterial blocks 12-word and 24-word mnemonic passphrases', () => {
  const seed24 = 'abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual';
  const r24 = detectSecretMaterial(seed24);
  assert.equal(r24.isSecret, true);
  assert.equal(r24.code, 'MNEMONIC_PASSPHRASE');

  const seed12 = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima';
  const r12 = detectSecretMaterial(seed12);
  assert.equal(r12.isSecret, true);
  assert.equal(r12.code, 'MNEMONIC_PASSPHRASE');
});

test('detectSecretMaterial blocks 64-hex private key material and sanitizeForLog redacts secrets', () => {
  const hexKey = 'a'.repeat(64);
  const rHex = detectSecretMaterial(hexKey);
  assert.equal(rHex.isSecret, true);
  assert.equal(sanitizeForLog(hexKey), '[REDACTED_SECRET]');
  assert.equal(sanitizeForLog('https://discord.com/api/webhooks/123/secret-token'), '[REDACTED_WEBHOOK_URL]');
});

test('crc16Xmodem matches standard check value for 123456789', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc16Xmodem(bytes), 0x31c3);
});
