import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReceiptHash, GENESIS_HASH, ReceiptLedger } from '../src/core/ledger.js';

test('ReceiptLedger chains SHA-256 hashes, deduplicates by eventHash, and catches 1-byte tamper', () => {
  const ledger = new ReceiptLedger({ dbPath: ':memory:', maxReceipts: 1000 });
  try {
    const r1 = ledger.append({
      eventHash: 'ev-1',
      sourceMode: 'SIMULATED_REPLAY',
      eventType: 'ACCOUNT_SNAPSHOT',
      severity: 'OK',
      summary: 'Initial snapshot',
    });
    assert.equal(r1.inserted, true);
    assert.equal(r1.receipt.prevHash, GENESIS_HASH);

    // Idempotent duplicate
    const dup = ledger.append({
      eventHash: 'ev-1',
      sourceMode: 'SIMULATED_REPLAY',
      eventType: 'ACCOUNT_SNAPSHOT',
      severity: 'OK',
      summary: 'Initial snapshot',
    });
    assert.equal(dup.inserted, false);
    assert.equal(ledger.count(), 1);

    const r2 = ledger.append({
      eventHash: 'ev-2',
      sourceMode: 'SIMULATED_REPLAY',
      eventType: 'LOCKUP_WARNING',
      severity: 'WARN',
      summary: 'Lockup warning',
    });
    assert.equal(r2.receipt.prevHash, r1.receipt.currHash);

    const r3 = ledger.append({
      eventHash: 'ev-3',
      sourceMode: 'SIMULATED_REPLAY',
      eventType: 'SWEEPER_ALERT',
      severity: 'ALERT',
      summary: 'Sweeper detected',
    });
    assert.equal(r3.receipt.prevHash, r2.receipt.currHash);

    const okBefore = ledger.verifyChain();
    assert.equal(okBefore.ok, true);
    assert.equal(okBefore.count, 3);

    // Formatted rows include payloadJson so clients can verify SHA-256(prevHash + payloadJson) locally
    const listed = ledger.list({ limit: 10, order: 'asc' });
    assert.equal(listed.length, 3);
    for (const item of listed) {
      assert.equal(typeof item.payloadJson, 'string');
      assert.equal(computeReceiptHash(item.prevHash, item.payloadJson), item.currHash);
    }

    // Mutate 1 byte in seq #2
    ledger.tamperOneByte(2);
    const badAfter = ledger.verifyChain();
    assert.equal(badAfter.ok, false);
    assert.equal(badAfter.failedSeq, 2);
    assert.equal(badAfter.message, 'CHAIN TAMPERED @ seq #2');

    // CSV and JSON export
    const csv = ledger.exportData('csv');
    assert.ok(csv.startsWith('seq,source_mode,event_type,'));
    const json = JSON.parse(ledger.exportData('json'));
    assert.equal(json.count, 3);
    assert.equal(json.verification.ok, false);
  } finally {
    ledger.close();
  }
});

test('ReceiptLedger rotation cap preserves cryptographic chain continuity', () => {
  const ledger = new ReceiptLedger({ dbPath: ':memory:', maxReceipts: 100 });
  try {
    const batch = [];
    for (let i = 1; i <= 125; i += 1) {
      batch.push({
        eventHash: `rot-${i}`,
        sourceMode: 'LIVE_MAINNET',
        eventType: 'ACCOUNT_SNAPSHOT',
        severity: 'OK',
        summary: `Receipt ${i}`,
      });
    }
    ledger.appendBatch(batch);
    assert.equal(ledger.count(), 100);
    const ver = ledger.verifyChain();
    assert.equal(ver.ok, true);
    assert.equal(ver.count, 100);
  } finally {
    ledger.close();
  }
});
