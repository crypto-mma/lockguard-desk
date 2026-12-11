#!/usr/bin/env node
// Continuous Real Pi Mainnet Soak Test Runner for LockGuard Desk.
// Polls live Pi Mainnet Horizon using HorizonClient, ReceiptLedger (SQLite WAL),
// and LockGuardEngine, verifying the SHA-256 hash chain at every checkpoint and
// writing atomic JSON snapshots.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_HORIZON_URL, loadConfig, SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';
import { LockGuardEngine } from '../src/core/engine.js';
import { validatePublicKey } from '../src/core/guard.js';

export function computePercentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export function formatShortKey(publicKey) {
  const s = String(publicKey || '');
  if (s.length <= 12) return s;
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

export function parseSoakArgs(argv = process.argv.slice(2)) {
  const opts = {
    durationSec: 86400,
    intervalSec: 60,
    checkpointSec: 3600,
    output: './data/soak-24h-live.json',
    dataDir: './data/soak-24h-db',
    account: SAMPLE_MAINNET_PUBLIC_KEY,
    horizonUrl: DEFAULT_HORIZON_URL,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--duration-sec' && next !== undefined) {
      opts.durationSec = Math.max(10, Number.parseInt(next, 10) || 86400);
      i += 1;
    } else if (arg === '--interval-sec' && next !== undefined) {
      opts.intervalSec = Math.max(10, Number.parseInt(next, 10) || 60);
      i += 1;
    } else if (arg === '--checkpoint-sec' && next !== undefined) {
      opts.checkpointSec = Math.max(10, Number.parseInt(next, 10) || 3600);
      i += 1;
    } else if (arg === '--output' && next !== undefined) {
      opts.output = next;
      i += 1;
    } else if (arg === '--data-dir' && next !== undefined) {
      opts.dataDir = next;
      i += 1;
    } else if (arg === '--account' && next !== undefined) {
      opts.account = next;
      i += 1;
    } else if (arg === '--horizon-url' && next !== undefined) {
      opts.horizonUrl = next;
      i += 1;
    }
  }

  return opts;
}

function getFileSizeKb(filePath) {
  try {
    if (!fs.existsSync(filePath)) return 0;
    return Number((fs.statSync(filePath).size / 1024).toFixed(2));
  } catch {
    return 0;
  }
}

function atomicWriteJson(filePath, data) {
  const absPath = path.resolve(filePath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const tmpPath = `${absPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, absPath);
}

export async function runSoak(rawOpts = {}) {
  const opts = {
    durationSec: 86400,
    intervalSec: 60,
    checkpointSec: 3600,
    output: './data/soak-24h-live.json',
    dataDir: './data/soak-24h-db',
    account: SAMPLE_MAINNET_PUBLIC_KEY,
    horizonUrl: DEFAULT_HORIZON_URL,
    ...rawOpts,
  };

  const keyCheck = validatePublicKey(opts.account);
  if (!keyCheck.ok) {
    throw new Error(`Invalid --account public key: ${keyCheck.message}`);
  }
  const publicKey = keyCheck.publicKey;
  const absDataDir = path.resolve(opts.dataDir);
  const absOutput = path.resolve(opts.output);

  fs.mkdirSync(absDataDir, { recursive: true });

  const config = loadConfig({
    PREVIEW_MODE: 'solohost',
    DATA_DIR: absDataDir,
    HORIZON_URL: opts.horizonUrl,
    WATCH_PUBLIC_KEYS: publicKey,
    POLL_INTERVAL_SEC: String(Math.max(10, opts.intervalSec)),
    NODE_PROBE_ENABLED: 'false',
  });

  let raw429InCurrentPoll = 0;
  const baseFetch = opts.fetchImpl || globalThis.fetch;
  const trackedFetch = async (url, init) => {
    const res = await baseFetch(url, init);
    if (res && res.status === 429) {
      raw429InCurrentPoll += 1;
    }
    return res;
  };

  const engine = new LockGuardEngine(config, { fetchImpl: trackedFetch });
  const dbPath = config.dbPath;
  const walPath = `${dbPath}-wal`;

  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const endMs = startedMs + opts.durationSec * 1000;

  let totalPolls = 0;
  let successfulPolls = 0;
  let failedPolls = 0;
  let http429Count = 0;
  let http429RecoveredCount = 0;
  let pending429Count = 0;
  let peakRssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
  let lastError = null;
  const latenciesMs = [];
  const checkpoints = [];

  let stopRequested = false;
  let activeSleepTimer = null;
  let wakeSleep = null;

  const requestStop = (signalName) => {
    if (stopRequested) return;
    stopRequested = true;
    console.log(`[soak] Received ${signalName}, finalizing checkpoint...`);
    if (activeSleepTimer) {
      clearTimeout(activeSleepTimer);
      activeSleepTimer = null;
    }
    if (wakeSleep) {
      const fn = wakeSleep;
      wakeSleep = null;
      fn();
    }
  };

  const onSigTerm = () => requestStop('SIGTERM');
  const onSigInt = () => requestStop('SIGINT');
  process.on('SIGTERM', onSigTerm);
  process.on('SIGINT', onSigInt);

  const sleepInterruptible = (ms) => new Promise((resolve) => {
    if (stopRequested || ms <= 0) return resolve();
    wakeSleep = resolve;
    activeSleepTimer = setTimeout(() => {
      activeSleepTimer = null;
      wakeSleep = null;
      resolve();
    }, ms);
  });

  const executePoll = async () => {
    totalPolls += 1;
    raw429InCurrentPoll = 0;
    try {
      const state = await engine.watchAccount(publicKey, {
        bypassBackoff: false,
        switchMode: false,
      });
      successfulPolls += 1;
      lastError = null;
      const lat = state?.snapshot?.latencyMs;
      if (typeof lat === 'number' && Number.isFinite(lat)) {
        latenciesMs.push(lat);
      }
      if (pending429Count > 0) {
        http429RecoveredCount += pending429Count;
        pending429Count = 0;
      }
    } catch (err) {
      failedPolls += 1;
      lastError = err?.message || String(err);
      const is429 = err?.status === 429 || raw429InCurrentPoll > 0;
      if (is429) {
        const inc = Math.max(1, raw429InCurrentPoll);
        http429Count += inc;
        pending429Count += inc;
      }
    }
    const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
    if (rssMb > peakRssMb) peakRssMb = rssMb;
  };

  const recordCheckpoint = (statusLabel) => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const uptimeSec = Math.round((nowMs - startedMs) / 1000);
    const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
    if (rssMb > peakRssMb) peakRssMb = rssMb;

    const verify = engine.liveLedger.verifyChain();
    const receiptsCount = engine.liveLedger.count();
    const sqliteDbKb = getFileSizeKb(dbPath);
    const sqliteWalKb = getFileSizeKb(walPath);
    const p50Ms = computePercentile(latenciesMs, 50);
    const p95Ms = computePercentile(latenciesMs, 95);
    const latestLedger = engine.horizon.getHealth().latestLedger;

    const cp = {
      hourIndex: checkpoints.length,
      timestamp: nowIso,
      uptimeSec,
      rssMb,
      sqliteDbKb,
      sqliteWalKb,
      horizonP50Ms: p50Ms,
      horizonP95Ms: p95Ms,
      http429Count,
      http429RecoveredCount,
      receiptsCount,
      verifyChainOk: Boolean(verify.ok),
      latestLedger,
    };
    checkpoints.push(cp);

    const report = {
      startedAt,
      updatedAt: nowIso,
      status: statusLabel,
      pid: process.pid,
      targetDurationSec: opts.durationSec,
      pollIntervalSec: opts.intervalSec,
      checkpointIntervalSec: opts.checkpointSec,
      accountShort: formatShortKey(publicKey),
      horizonUrl: config.horizonUrl,
      uptimeSec,
      totalPolls,
      successfulPolls,
      failedPolls,
      http429Count,
      http429RecoveredCount,
      horizonLatencyP50Ms: p50Ms,
      horizonLatencyP95Ms: p95Ms,
      receiptsCount,
      verifyChainOk: Boolean(verify.ok),
      latestRssMb: rssMb,
      peakRssMb,
      sqliteDbKb,
      sqliteWalKb,
      latestLedger,
      lastError,
      checkpoints,
    };

    atomicWriteJson(absOutput, report);
    console.log(
      `[soak] checkpoint #${cp.hourIndex} (${statusLabel}) uptime=${uptimeSec}s polls=${successfulPolls}/${totalPolls} ` +
      `p50=${p50Ms}ms p95=${p95Ms}ms 429=${http429Count} receipts=${receiptsCount} verifyChainOk=${cp.verifyChainOk} ` +
      `rss=${rssMb}MB db=${sqliteDbKb}KB wal=${sqliteWalKb}KB ledger=${latestLedger}`
    );
    return report;
  };

  try {
    console.log(
      `[soak] Starting live Pi Mainnet soak: account=${formatShortKey(publicKey)} duration=${opts.durationSec}s ` +
      `interval=${opts.intervalSec}s checkpoint=${opts.checkpointSec}s pid=${process.pid}`
    );

    // Initial poll and checkpoint 0
    await executePoll();
    recordCheckpoint('running');

    let nextCheckpointMs = startedMs + opts.checkpointSec * 1000;
    let nextPollMs = startedMs + opts.intervalSec * 1000;

    while (!stopRequested && Date.now() < endMs) {
      const now = Date.now();
      const targetWake = Math.min(nextPollMs, nextCheckpointMs, endMs);
      if (targetWake > now) {
        await sleepInterruptible(targetWake - now);
      }
      if (stopRequested) break;

      const afterWake = Date.now();
      if (afterWake >= nextPollMs && afterWake < endMs) {
        await executePoll();
        while (nextPollMs <= Date.now()) {
          nextPollMs += opts.intervalSec * 1000;
        }
      }

      if (Date.now() >= nextCheckpointMs && Date.now() < endMs) {
        recordCheckpoint('running');
        while (nextCheckpointMs <= Date.now()) {
          nextCheckpointMs += opts.checkpointSec * 1000;
        }
      }
    }

    const finalStatus = stopRequested && Date.now() < endMs ? 'stopped' : 'completed';
    return recordCheckpoint(finalStatus);
  } finally {
    process.off('SIGTERM', onSigTerm);
    process.off('SIGINT', onSigInt);
    engine.stop();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseSoakArgs(process.argv.slice(2));
  runSoak(opts).catch((err) => {
    console.error('[soak] Fatal error:', err);
    process.exit(1);
  });
}
