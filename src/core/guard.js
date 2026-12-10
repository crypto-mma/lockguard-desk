// Zero-Secret Key and Seed Guard:
// Validates 56-character Stellar/Pi StrKey G... public keys using RFC 4648 Base32
// decoding and CRC16-XMODEM checksum verification, and rejects S... secret seeds
// and 12/24-word mnemonic passphrases before any network call or persistence.

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BASE32_MAP = new Map(BASE32_ALPHABET.split('').map((ch, idx) => [ch, idx]));

const VERSION_BYTE_ED25519_PUBLIC_KEY = 6 << 3; // 48 ('G' in Base32)
const VERSION_BYTE_ED25519_SECRET_SEED = 18 << 3; // 144 ('S' in Base32)

/**
 * Computes CRC16-XMODEM checksum (polynomial 0x1021, initial value 0x0000).
 * Stellar StrKey stores the 16-bit CRC in little-endian order at bytes 33..34.
 */
export function crc16Xmodem(bytes) {
  let crc = 0x0000;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc;
}

/**
 * Decodes an unpadded RFC 4648 Base32 string into a Uint8Array.
 * Returns null if any character is outside the Base32 alphabet.
 */
export function decodeBase32(input) {
  if (typeof input !== 'string' || input.length === 0) return null;
  const clean = input.toUpperCase();
  let bits = 0;
  let value = 0;
  const out = [];

  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_MAP.get(clean[i]);
    if (idx === undefined) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

/**
 * Encodes bytes to unpadded RFC 4648 Base32 (used by tests to construct deterministic StrKeys).
 */
export function encodeBase32(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32_ALPHABET[(value >>> bits) & 0x1f];
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 0x1f];
  }
  return out;
}

/**
 * Builds a valid StrKey for a given version byte and 32-byte payload (helper for tests).
 */
export function encodeStrKey(versionByte, raw32) {
  if (!(raw32 instanceof Uint8Array) || raw32.length !== 32) {
    throw new Error('StrKey payload must be exactly 32 bytes');
  }
  const payload = new Uint8Array(35);
  payload[0] = versionByte;
  payload.set(raw32, 1);
  const crc = crc16Xmodem(payload.subarray(0, 33));
  payload[33] = crc & 0xff;
  payload[34] = (crc >>> 8) & 0xff;
  return encodeBase32(payload);
}

/**
 * Detects whether arbitrary text contains a secret key (S...) or a mnemonic passphrase
 * (12 or 24 lowercase alphabetic words, or >= 12 space-separated words).
 */
export function detectSecretMaterial(rawInput) {
  if (typeof rawInput !== 'string') {
    return { isSecret: false, reason: null };
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { isSecret: false, reason: null };
  }

  // Check for Stellar/Pi S... secret seed anywhere in the input
  const upperTokens = trimmed.split(/[\s,;:|]+/).filter(Boolean);
  for (const token of upperTokens) {
    if (/^S[A-Z2-7]{10,55}$/i.test(token)) {
      const upper = token.toUpperCase();
      if (upper.length === 56) {
        const decoded = decodeBase32(upper);
        if (decoded && decoded.length === 35 && decoded[0] === VERSION_BYTE_ED25519_SECRET_SEED) {
          return {
            isSecret: true,
            code: 'SECRET_SEED_S_KEY',
            reason: 'Blocked Stellar/Pi S... secret seed. Watch-only G... public keys only.',
          };
        }
      }
      return {
        isSecret: true,
        code: 'SECRET_SEED_PREFIX',
        reason: 'Blocked S... secret key pattern. Watch-only G... public keys only.',
      };
    }
  }

  // Check for 12-word or 24-word mnemonic / passphrase
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 12) {
    const alphaWordCount = words.filter((w) => /^[a-zA-Z]{2,20}$/.test(w)).length;
    if (alphaWordCount >= 12 || words.length === 12 || words.length === 24) {
      return {
        isSecret: true,
        code: 'MNEMONIC_PASSPHRASE',
        reason: `Blocked ${words.length}-word seed/passphrase locally (0 bytes transmitted or stored).`,
      };
    }
  }

  // Check for hex-encoded 64-char private key material
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(trimmed)) {
    return {
      isSecret: true,
      code: 'RAW_HEX_SECRET',
      reason: 'Blocked 64-hex raw key material. Enter a 56-char G... public key only.',
    };
  }

  return { isSecret: false, reason: null };
}

/**
 * Validates a 56-character Pi/Stellar StrKey public key (G...).
 * Returns { ok, publicKey?, blockedSecret?, code, message }.
 */
export function validatePublicKey(rawInput) {
  const secretCheck = detectSecretMaterial(rawInput);
  if (secretCheck.isSecret) {
    return {
      ok: false,
      blockedSecret: true,
      code: secretCheck.code,
      message: secretCheck.reason,
    };
  }

  if (typeof rawInput !== 'string') {
    return { ok: false, blockedSecret: false, code: 'EMPTY', message: 'Public key is required.' };
  }

  const normalized = rawInput.trim().toUpperCase();
  if (normalized.length !== 56 || !normalized.startsWith('G')) {
    return {
      ok: false,
      blockedSecret: false,
      code: 'INVALID_FORMAT',
      message: 'Public key must be a 56-character Base32 StrKey starting with G.',
    };
  }

  const decoded = decodeBase32(normalized);
  if (!decoded || decoded.length !== 35) {
    return {
      ok: false,
      blockedSecret: false,
      code: 'INVALID_BASE32',
      message: 'Public key contains invalid Base32 characters.',
    };
  }

  if (decoded[0] !== VERSION_BYTE_ED25519_PUBLIC_KEY) {
    return {
      ok: false,
      blockedSecret: false,
      code: 'INVALID_VERSION',
      message: 'StrKey version byte is not an Ed25519 public key.',
    };
  }

  const expectedCrc = crc16Xmodem(decoded.subarray(0, 33));
  const actualCrc = decoded[33] | (decoded[34] << 8);
  if (expectedCrc !== actualCrc) {
    return {
      ok: false,
      blockedSecret: false,
      code: 'CHECKSUM_MISMATCH',
      message: 'StrKey CRC16-XMODEM checksum failed. Check for typos in the public key.',
    };
  }

  return {
    ok: true,
    blockedSecret: false,
    code: 'OK',
    publicKey: normalized,
    message: 'Valid 56-character Pi Mainnet G... public key.',
  };
}

/**
 * Redacts any accidental secret material before logging or responding.
 */
export function sanitizeForLog(value) {
  if (typeof value !== 'string') return '';
  if (detectSecretMaterial(value).isSecret) return '[REDACTED_SECRET]';
  return value.replace(/https?:\/\/[^\s]*?(hooks|bot|token|webhook)[^\s]*/gi, '[REDACTED_WEBHOOK_URL]');
}
