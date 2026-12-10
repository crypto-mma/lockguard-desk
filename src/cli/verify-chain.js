#!/usr/bin/env node
// CLI tool: verifies the SHA-256 hash chain of a LockGuard Desk SQLite ledger.
// Usage: node src/cli/verify-chain.js [path/to/lockguard.db]

import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../config.js';
import { ReceiptLedger } from '../core/ledger.js';

const config = loadConfig(process.env);
const argPath = process.argv[2];
const dbPath = argPath ? path.resolve(argPath) : (config.dbPath === ':memory:' ? path.resolve('./data/lockguard.db') : config.dbPath);

if (!fs.existsSync(dbPath)) {
  console.log(JSON.stringify({
    ok: true,
    dbPath,
    count: 0,
    message: 'No SQLite ledger file created yet (0 receipts). Run LockGuard Desk in SoloHost mode to generate receipts.',
  }, null, 2));
  process.exit(0);
}

const ledger = new ReceiptLedger({ dbPath });
try {
  const result = ledger.verifyChain();
  console.log(JSON.stringify({ dbPath, ...result }, null, 2));
  process.exit(result.ok ? 0 : 1);
} finally {
  ledger.close();
}
