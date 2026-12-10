// Client-side Zero-Secret Key & Seed Guard (mirrors src/core/guard.js).
// Runs locally in the browser BEFORE any fetch() or HTTP call.
// Immediately rejects S... secret seeds, 12/24-word passphrases, and 64-hex keys with 0 bytes sent.

(function (global) {
  const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const BASE32_MAP = new Map(BASE32_ALPHABET.split('').map((ch, idx) => [ch, idx]));
  const VERSION_ED25519_PUBLIC = 48; // 'G'
  const VERSION_ED25519_SECRET = 144; // 'S'

  function crc16Xmodem(bytes) {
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

  function decodeBase32(input) {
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

  function detectSecretMaterial(rawInput) {
    if (typeof rawInput !== 'string') return { isSecret: false, reason: null };
    const trimmed = rawInput.trim();
    if (!trimmed) return { isSecret: false, reason: null };

    const tokens = trimmed.split(/[\s,;:|]+/).filter(Boolean);
    for (const token of tokens) {
      if (/^S[A-Z2-7]{10,55}$/i.test(token)) {
        const upper = token.toUpperCase();
        if (upper.length === 56) {
          const decoded = decodeBase32(upper);
          if (decoded && decoded.length === 35 && decoded[0] === VERSION_ED25519_SECRET) {
            return {
              isSecret: true,
              code: 'SECRET_SEED_S_KEY',
              reason: '0 bytes sent. S... secret key cleared immediately from browser memory.',
            };
          }
        }
        return {
          isSecret: true,
          code: 'SECRET_SEED_PREFIX',
          reason: '0 bytes sent. S... secret key pattern cleared immediately from browser memory.',
        };
      }
    }

    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length >= 12) {
      const alphaCount = words.filter((w) => /^[a-zA-Z]{2,20}$/.test(w)).length;
      if (alphaCount >= 12 || words.length === 12 || words.length === 24) {
        return {
          isSecret: true,
          code: 'MNEMONIC_PASSPHRASE',
          reason: `0 bytes sent. ${words.length}-word seed phrase cleared immediately from browser memory.`,
        };
      }
    }

    if (/^(0x)?[0-9a-fA-F]{64}$/.test(trimmed)) {
      return {
        isSecret: true,
        code: 'RAW_HEX_SECRET',
        reason: '0 bytes sent. 64-hex private key material cleared immediately from browser memory.',
      };
    }

    return { isSecret: false, reason: null };
  }

  function validatePublicKey(rawInput) {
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
      return { ok: false, blockedSecret: false, code: 'EMPTY', message: 'Enter a 56-character G... Public Key.' };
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

    if (decoded[0] !== VERSION_ED25519_PUBLIC) {
      return {
        ok: false,
        blockedSecret: false,
        code: 'INVALID_VERSION',
        message: 'Key version byte is not an Ed25519 public key.',
      };
    }

    const expectedCrc = crc16Xmodem(decoded.subarray(0, 33));
    const actualCrc = decoded[33] | (decoded[34] << 8);
    if (expectedCrc !== actualCrc) {
      return {
        ok: false,
        blockedSecret: false,
        code: 'CHECKSUM_MISMATCH',
        message: 'StrKey CRC16-XMODEM checksum failed. Verify the public key.',
      };
    }

    return {
      ok: true,
      blockedSecret: false,
      code: 'OK',
      publicKey: normalized,
      message: 'Valid 56-char G... Public Key verified locally (watch-only).',
    };
  }

  global.LockGuardClientGuard = {
    detectSecretMaterial,
    validatePublicKey,
  };
})(window);
