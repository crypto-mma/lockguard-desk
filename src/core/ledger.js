// Tamper-Evident SHA-256 Hash-Chain Receipt Ledger backed by Node 22 built-in node:sqlite.
// Chain rule: curr_hash = SHA-256(prev_hash || canonical_payload_json)
// Genesis prev_hash = "0".repeat(64)
// Enforces idempotent event_hash deduplication and bounded MAX_RECEIPTS rotation.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const GENESIS_HASH = '0'.repeat(64);

/**
 * Deterministic recursive key-sorted JSON serializer for canonical hashing.
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  const pairs = keys
    .filter((k) => value[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`);
  return `{${pairs.join(',')}}`;
}

export function computeReceiptHash(prevHash, canonicalPayload) {
  return crypto
    .createHash('sha256')
    .update(String(prevHash))
    .update(String(canonicalPayload))
    .digest('hex');
}

function escapeCsvField(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export class ReceiptLedger {
  constructor(options = {}) {
    this.dbPath = options.dbPath || ':memory:';
    this.maxReceipts = Math.max(100, options.maxReceipts ?? 100000);

    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    this.db = new DatabaseSync(this.dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS receipts (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        event_hash TEXT NOT NULL UNIQUE,
        source_mode TEXT NOT NULL,
        event_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        public_key TEXT,
        summary TEXT NOT NULL,
        explorer_url TEXT,
        payload_json TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        curr_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_receipts_source_mode ON receipts(source_mode);
      CREATE TABLE IF NOT EXISTS ledger_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    this.stmtLast = this.db.prepare('SELECT seq, curr_hash FROM receipts ORDER BY seq DESC LIMIT 1');
    this.stmtByEventHash = this.db.prepare('SELECT * FROM receipts WHERE event_hash = ? LIMIT 1');
    this.stmtInsert = this.db.prepare(`
      INSERT INTO receipts (
        event_hash, source_mode, event_type, severity, public_key,
        summary, explorer_url, payload_json, prev_hash, curr_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.stmtCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM receipts');
    this.stmtGetMeta = this.db.prepare('SELECT value FROM ledger_meta WHERE key = ?');
    this.stmtSetMeta = this.db.prepare(`
      INSERT INTO ledger_meta (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);

    if (!this.stmtGetMeta.get('anchor_prev_hash')) {
      this.stmtSetMeta.run('anchor_prev_hash', GENESIS_HASH);
    }
  }

  close() {
    this.db.close();
  }

  /**
   * Appends a single receipt idempotently (deduplicated by eventHash).
   * Returns { inserted: boolean, receipt }.
   */
  append(event) {
    const existing = this.stmtByEventHash.get(event.eventHash);
    if (existing) {
      return { inserted: false, receipt: this._formatRow(existing) };
    }

    const createdAt = event.timestamp || new Date().toISOString();
    const payloadObj = {
      eventHash: event.eventHash,
      sourceMode: event.sourceMode || 'LIVE_MAINNET',
      eventType: event.eventType,
      severity: event.severity || 'INFO',
      publicKey: event.publicKey || null,
      summary: event.summary,
      explorerUrl: event.explorerUrl || null,
      metadata: event.metadata || {},
      timestamp: createdAt,
    };
    const payloadJson = canonicalJson(payloadObj);

    const last = this.stmtLast.get();
    const prevHash = last ? last.curr_hash : this._getAnchorHash();
    const currHash = computeReceiptHash(prevHash, payloadJson);

    const result = this.stmtInsert.run(
      event.eventHash,
      payloadObj.sourceMode,
      payloadObj.eventType,
      payloadObj.severity,
      payloadObj.publicKey,
      payloadObj.summary,
      payloadObj.explorerUrl,
      payloadJson,
      prevHash,
      currHash,
      createdAt
    );

    const seq = Number(result.lastInsertRowid);
    this._enforceRotationCap();

    return {
      inserted: true,
      receipt: {
        seq,
        eventHash: event.eventHash,
        sourceMode: payloadObj.sourceMode,
        eventType: payloadObj.eventType,
        severity: payloadObj.severity,
        publicKey: payloadObj.publicKey,
        summary: payloadObj.summary,
        explorerUrl: payloadObj.explorerUrl,
        payloadJson,
        metadata: payloadObj.metadata,
        prevHash,
        currHash,
        createdAt,
      },
    };
  }

  /**
   * Appends a batch of events inside a single SQLite transaction (fast for benchmarks).
   */
  appendBatch(events) {
    this.db.exec('BEGIN');
    const results = [];
    try {
      for (const ev of events) {
        results.push(this.append(ev));
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return results;
  }

  _getAnchorHash() {
    const row = this.stmtGetMeta.get('anchor_prev_hash');
    return row ? row.value : GENESIS_HASH;
  }

  /**
   * Keeps disk growth bounded by trimming oldest receipts beyond maxReceipts
   * while advancing anchor_prev_hash so verifyChain() remains cryptographically intact.
   */
  _enforceRotationCap() {
    const { cnt } = this.stmtCount.get();
    if (cnt <= this.maxReceipts) return 0;

    const excess = cnt - this.maxReceipts;
    const cutoffRows = this.db
      .prepare('SELECT seq, curr_hash FROM receipts ORDER BY seq ASC LIMIT ?')
      .all(excess);
    if (cutoffRows.length === 0) return 0;

    const lastRemoved = cutoffRows[cutoffRows.length - 1];
    this.db.prepare('DELETE FROM receipts WHERE seq <= ?').run(lastRemoved.seq);
    this.stmtSetMeta.run('anchor_prev_hash', lastRemoved.curr_hash);
    return cutoffRows.length;
  }

  /**
   * Lists receipts (newest first by default).
   */
  list({ limit = 100, sourceMode = null, order = 'desc' } = {}) {
    const dir = order === 'asc' ? 'ASC' : 'DESC';
    const lim = Math.min(10000, Math.max(1, Number(limit) || 100));
    let rows;
    if (sourceMode) {
      rows = this.db
        .prepare(`SELECT * FROM receipts WHERE source_mode = ? ORDER BY seq ${dir} LIMIT ?`)
        .all(sourceMode, lim);
    } else {
      rows = this.db
        .prepare(`SELECT * FROM receipts ORDER BY seq ${dir} LIMIT ?`)
        .all(lim);
    }
    return rows.map((r) => this._formatRow(r));
  }

  count() {
    return Number(this.stmtCount.get().cnt);
  }

  getBySeq(seq) {
    const n = Number(seq);
    if (!Number.isInteger(n) || n < 1) return null;
    const row = this.db.prepare('SELECT * FROM receipts WHERE seq = ? LIMIT 1').get(n);
    return row ? this._formatRow(row) : null;
  }

  /**
   * Verifies the entire SHA-256 hash chain from anchor_prev_hash to tip.
   * Detects any 1-byte modification in payload_json, prev_hash, or curr_hash.
   */
  verifyChain() {
    const started = performance.now();
    let expectedPrev = this._getAnchorHash();
    const stmt = this.db.prepare('SELECT seq, payload_json, prev_hash, curr_hash FROM receipts ORDER BY seq ASC');
    let checked = 0;

    for (const row of stmt.iterate()) {
      checked += 1;
      if (row.prev_hash !== expectedPrev) {
        return {
          ok: false,
          count: checked,
          failedSeq: row.seq,
          reason: 'PREV_HASH_MISMATCH',
          expectedHash: expectedPrev,
          actualHash: row.prev_hash,
          elapsedMs: Number((performance.now() - started).toFixed(2)),
          message: `CHAIN TAMPERED @ seq #${row.seq}`,
        };
      }
      const recomputed = computeReceiptHash(row.prev_hash, row.payload_json);
      if (recomputed !== row.curr_hash) {
        return {
          ok: false,
          count: checked,
          failedSeq: row.seq,
          reason: 'CURR_HASH_MISMATCH',
          expectedHash: recomputed,
          actualHash: row.curr_hash,
          elapsedMs: Number((performance.now() - started).toFixed(2)),
          message: `CHAIN TAMPERED @ seq #${row.seq}`,
        };
      }
      expectedPrev = row.curr_hash;
    }

    return {
      ok: true,
      count: checked,
      elapsedMs: Number((performance.now() - started).toFixed(2)),
      message: checked === 0
        ? 'CHAIN VERIFIED: 0 RECEIPTS (GENESIS)'
        : `CHAIN VERIFIED: ${checked} RECEIPTS PASS`,
    };
  }

  /**
   * Mutates 1 byte inside a receipt's payload_json directly in SQLite to prove tamper detection.
   * Only targets a specific seq (or latest SIMULATED_REPLAY receipt by default).
   */
  tamperOneByte(targetSeq = null) {
    let row;
    if (targetSeq !== null && targetSeq !== undefined) {
      row = this.db.prepare('SELECT seq, payload_json FROM receipts WHERE seq = ?').get(targetSeq);
    } else {
      row = this.db
        .prepare("SELECT seq, payload_json FROM receipts WHERE source_mode = 'SIMULATED_REPLAY' ORDER BY seq DESC LIMIT 1")
        .get();
      if (!row) {
        row = this.db.prepare('SELECT seq, payload_json FROM receipts ORDER BY seq DESC LIMIT 1').get();
      }
    }

    if (!row) {
      return { ok: false, message: 'No receipts available to tamper.' };
    }

    const orig = row.payload_json;
    // Flip a single byte inside payload_json (append space or change 1 char deterministically)
    const idx = Math.max(1, Math.floor(orig.length / 2));
    const ch = orig[idx];
    const flipped = ch === 'X' ? 'Y' : 'X';
    const mutated = orig.slice(0, idx) + flipped + orig.slice(idx + 1);

    this.db.prepare('UPDATE receipts SET payload_json = ? WHERE seq = ?').run(mutated, row.seq);
    return { ok: true, tamperedSeq: row.seq };
  }

  /**
   * Clears all receipts and resets genesis anchor (used by Reset Replay / demo ledger).
   */
  reset() {
    this.db.exec('DELETE FROM receipts;');
    try {
      this.db.exec("DELETE FROM sqlite_sequence WHERE name = 'receipts';");
    } catch {
      // sqlite_sequence table is created lazily by SQLite on first autoincrement insert
    }
    this.stmtSetMeta.run('anchor_prev_hash', GENESIS_HASH);
  }

  /**
   * Exports all receipts in CSV or JSON format.
   */
  exportData(format = 'json', { sourceMode = null } = {}) {
    const receipts = this.list({ limit: 10000, sourceMode, order: 'asc' });
    const verification = this.verifyChain();

    if (format === 'csv') {
      const header = [
        'seq',
        'source_mode',
        'event_type',
        'severity',
        'public_key',
        'summary',
        'created_at',
        'prev_hash',
        'curr_hash',
        'explorer_url',
      ].join(',');
      const lines = receipts.map((r) =>
        [
          r.seq,
          r.sourceMode,
          r.eventType,
          r.severity,
          r.publicKey || '',
          r.summary,
          r.createdAt,
          r.prevHash,
          r.currHash,
          r.explorerUrl || '',
        ]
          .map(escapeCsvField)
          .join(',')
      );
      return `${header}\n${lines.join('\n')}\n`;
    }

    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        verification,
        count: receipts.length,
        receipts,
      },
      null,
      2
    );
  }

  _formatRow(row) {
    let metadata = {};
    try {
      const parsed = JSON.parse(row.payload_json);
      metadata = parsed.metadata || {};
    } catch {
      metadata = { tamperedPayload: true };
    }
    return {
      seq: row.seq,
      eventHash: row.event_hash,
      sourceMode: row.source_mode,
      eventType: row.event_type,
      severity: row.severity,
      publicKey: row.public_key,
      summary: row.summary,
      explorerUrl: row.explorer_url,
      payloadJson: row.payload_json,
      metadata,
      prevHash: row.prev_hash,
      currHash: row.curr_hash,
      createdAt: row.created_at,
    };
  }
}
