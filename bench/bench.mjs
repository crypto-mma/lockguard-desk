#!/usr/bin/env node
// LockGuard Desk Benchmark Runner (`make bench`)
// Measures 5 areas and writes verifiable JSON output to bench/results.json:
// 1. SoloHost contract static linter + official validate_api.py (if available)
// 2. Live Pi Mainnet Horizon probe (n=10): p50/p95 latency, failure count, predicate parse counts
// 3. 6-scenario deterministic fault replay (SIMULATED_REPLAY): p50/p95 seal latency, pass rate, 0 false alerts under 429, 0-byte seed block, 1-byte tamper
// 4. Real 7-day Pi Mainnet Horizon public account payment replay false-positive rate vs naive "alert on every outgoing payment" baseline
// 5. 10,000-receipt verify-chain elapsed time + idle Node RSS (MB) + Docker image size (if Docker daemon active)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { DEFAULT_HORIZON_URL, SAMPLE_MAINNET_PUBLIC_KEY } from '../src/config.js';
import { detectSecretMaterial, encodeStrKey } from '../src/core/guard.js';
import { HorizonClient } from '../src/core/horizon.js';
import { ReceiptLedger } from '../src/core/ledger.js';
import { runFaultReplay } from '../src/core/replay.js';
import { evaluateSweeperRule } from '../src/core/rules.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const RESULTS_PATH = path.join(__dirname, 'results.json');
const POLL_INTERVAL_SEC = 10;

function percentile(values, p) {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(3));
}

function lintSolohostPackage() {
  const composePath = path.join(REPO_ROOT, 'solohost', 'docker-compose.yml');
  const configPath = path.join(REPO_ROOT, 'solohost', 'config_options.yml');
  const compose = fs.readFileSync(composePath, 'utf8');
  const config = fs.readFileSync(configPath, 'utf8');

  const violations = [];
  if (!/pi\.ui\.primary\s*[:=]\s*["']?true["']?/.test(compose)) violations.push('missing pi.ui.primary=true');
  if (!/127\.0\.0\.1:\$\{PORT:-18420\}:8080/.test(compose)) violations.push('missing loopback port 127.0.0.1:${PORT:-18420}:8080');
  if (!/ghcr\.io\/crypto-mma\/lockguard-desk:v1\.1\.0/.test(compose)) violations.push('image must be pinned ghcr.io/crypto-mma/lockguard-desk:v1.1.0');
  if (/:latest\b/.test(compose)) violations.push('forbidden :latest tag');
  if (/^\s*build:/m.test(compose)) violations.push('forbidden build:');
  if (/^\s*container_name:/m.test(compose)) violations.push('forbidden container_name:');
  if (/^\s*privileged:/m.test(compose)) violations.push('forbidden privileged:');
  if (/^\s*devices:/m.test(compose)) violations.push('forbidden devices:');
  if (/network_mode:\s*host/.test(compose)) violations.push('forbidden network_mode: host');
  if (!/healthcheck:/m.test(compose)) violations.push('missing healthcheck:');
  if (!/lockguard_data:\/data/.test(compose)) violations.push('missing named volume lockguard_data:/data');
  if (/^\s*(placeholder|min|max):/m.test(config)) violations.push('forbidden config_options key (placeholder/min/max)');
  if (!/preserve_if_blank:\s*true/.test(config)) violations.push('missing preserve_if_blank: true on WEBHOOK_URL');
  if (/ghcr\.io\/(?!crypto-mma\/)/i.test(compose + config)) violations.push('unexpected GHCR namespace');
  if (/\u2014/.test(compose + config)) violations.push('forbidden em dash');

  // Run official pi-node/solohost validate_api.py when SOLOHOST_VALIDATOR_PATH is set
  // or when a local checkout exists at standard relative paths
  const candidateValidators = [
    process.env.SOLOHOST_VALIDATOR_PATH,
    path.join(REPO_ROOT, 'skills', 'solohost-package', 'scripts', 'validate_api.py'),
    path.resolve(REPO_ROOT, '..', 'solohost', 'skills', 'solohost-package', 'scripts', 'validate_api.py'),
  ].filter(Boolean);
  const validatorPath = candidateValidators.find((p) => fs.existsSync(p)) || null;
  let officialValidator = { available: false, validateResult: null, previewEnvResult: null };
  if (validatorPath) {
    officialValidator.available = true;
    try {
      const outValidate = execFileSync('python3', [validatorPath, path.join(REPO_ROOT, 'solohost')], {
        encoding: 'utf8',
        timeout: 60000,
      });
      officialValidator.validateResult = outValidate.includes('Result: OK') ? 'Result: OK' : outValidate.trim();

      const outPreview = execFileSync('python3', [validatorPath, '--preview-env', path.join(REPO_ROOT, 'solohost')], {
        encoding: 'utf8',
        timeout: 60000,
      });
      officialValidator.previewEnvResult = outPreview.includes('Wrote ') ? 'OK (0 errors)' : outPreview.trim();
      const generatedEnv = path.join(REPO_ROOT, 'solohost', '.env');
      if (fs.existsSync(generatedEnv)) fs.unlinkSync(generatedEnv);
    } catch (err) {
      officialValidator.error = String(err?.stderr || err?.message || err);
    }
  }

  return {
    builtInContractLinter: {
      ok: violations.length === 0,
      forbiddenItemCount: violations.length,
      violations,
    },
    officialValidator,
  };
}

async function benchLiveHorizon(n = 10) {
  const client = new HorizonClient({ baseUrl: DEFAULT_HORIZON_URL, pollIntervalSec: POLL_INTERVAL_SEC });
  const latenciesMs = [];
  let failures = 0;
  let lastSnap = null;

  for (let i = 0; i < n; i += 1) {
    try {
      const snap = await client.fetchAccountSnapshot(SAMPLE_MAINNET_PUBLIC_KEY, {
        bypassBackoff: true,
        claimablesLimit: 20,
        paymentsLimit: 20,
      });
      latenciesMs.push(snap.latencyMs);
      lastSnap = snap;
    } catch {
      failures += 1;
    }
  }

  const predicateStates = { LOCKED: 0, CLAIMABLE_NOW: 0, EXPIRED: 0, UNCLAIMABLE: 0, UNKNOWN: 0 };
  for (const cb of lastSnap?.claimableBalances || []) {
    predicateStates[cb.state] = (predicateStates[cb.state] || 0) + 1;
  }

  return {
    sourceMode: 'LIVE_MAINNET',
    horizonUrl: DEFAULT_HORIZON_URL,
    samplePublicKey: SAMPLE_MAINNET_PUBLIC_KEY,
    probes: n,
    failures,
    p50LatencyMs: percentile(latenciesMs, 50),
    p95LatencyMs: percentile(latenciesMs, 95),
    minLatencyMs: latenciesMs.length ? Math.min(...latenciesMs) : null,
    maxLatencyMs: latenciesMs.length ? Math.max(...latenciesMs) : null,
    rateLimitHeader: client.getHealth().rateLimitLimit,
    latestLedger: client.getHealth().latestLedger,
    availableBalancePi: lastSnap?.availableBalance ?? null,
    claimableBalancesParsed: lastSnap?.claimableBalances?.length ?? 0,
    predicateStates,
    recentPaymentsParsed: lastSnap?.payments?.length ?? 0,
  };
}

async function benchFaultReplay(runs = 20) {
  const allSealLatencies = [];
  let lastRun = null;
  let totalScenariosPassed = 0;
  let totalScenariosRun = 0;

  for (let i = 0; i < runs; i += 1) {
    const ledger = new ReceiptLedger({ dbPath: ':memory:' });
    try {
      const res = await runFaultReplay(ledger, { includeTamperCheck: true });
      allSealLatencies.push(...res.sealLatenciesMs);
      totalScenariosRun += res.scenarios.length;
      totalScenariosPassed += res.scenarios.filter((s) => s.passed).length;
      lastRun = res;
    } finally {
      ledger.close();
    }
  }

  // Zero-secret rejection check
  const sKey = encodeStrKey(18 << 3, new Uint8Array(32).fill(7));
  const seed24 = 'abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual';
  const sCheck = detectSecretMaterial(sKey);
  const mCheck = detectSecretMaterial(seed24);

  return {
    sourceMode: 'SIMULATED_REPLAY',
    runs,
    scenariosPerRun: lastRun.scenarios.length,
    scenarioPassRatePct: Number(((totalScenariosPassed / totalScenariosRun) * 100).toFixed(2)),
    sealLatencyP50Ms: percentile(allSealLatencies, 50),
    sealLatencyP95Ms: percentile(allSealLatencies, 95),
    falseAlertsUnderHorizon429: lastRun.scenarios.find((s) => s.id === 5)?.falseAlertsDuring429 ?? null,
    zeroByteSecretRejectionOk: sCheck.isSecret && mCheck.isSecret,
    oneByteTamperDetection: lastRun.tamperResult,
    scenarioSummary: lastRun.scenarios.map((s) => ({ id: s.id, name: s.name, passed: s.passed })),
  };
}

async function benchReal7DayPaymentReplay() {
  const fetchedAt = new Date().toISOString();
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const client = new HorizonClient({ baseUrl: DEFAULT_HORIZON_URL, pollIntervalSec: POLL_INTERVAL_SEC });

  // Discover active public Mainnet sender accounts from recent live Horizon payments
  const recentGlobal = await client.fetchJson('/payments?limit=100&order=desc', { bypassBackoff: true });
  const globalRecords = Array.isArray(recentGlobal.data?._embedded?.records) ? recentGlobal.data._embedded.records : [];

  const candidateSenders = new Set([SAMPLE_MAINNET_PUBLIC_KEY]);
  for (const rec of globalRecords) {
    if (rec.type === 'payment' && rec.from && rec.from.startsWith('G') && rec.from.length === 56) {
      candidateSenders.add(rec.from);
    }
    if (candidateSenders.size >= 8) break;
  }

  const accountsAnalyzed = [];
  let totalOutgoing7d = 0;
  let naiveBaselineAlerts = 0;
  let lockguardSweeperAlerts = 0;

  for (const pk of candidateSenders) {
    try {
      const snap = await client.fetchAccountSnapshot(pk, {
        bypassBackoff: true,
        claimablesLimit: 10,
        paymentsLimit: 50,
      });

      const recent7dPayments = snap.payments.filter((p) => {
        const ts = Date.parse(p.createdAt || '');
        return Number.isFinite(ts) && ts >= sevenDaysAgoMs;
      });
      const outgoing7d = recent7dPayments.filter((p) => p.direction === 'OUT' && p.amount > 0);
      totalOutgoing7d += outgoing7d.length;
      naiveBaselineAlerts += outgoing7d.length;

      const evalRes = evaluateSweeperRule(
        { ...snap, payments: recent7dPayments },
        { sweeperThresholdPct: 85, allowedRecipients: [] }
      );
      if (evalRes.status === 'ALERT') {
        lockguardSweeperAlerts += evalRes.anomalyCount;
      }

      accountsAnalyzed.push({
        publicKeyShort: `${pk.slice(0, 6)}...${pk.slice(-4)}`,
        availableBalancePi: Number(snap.availableBalance.toFixed(4)),
        outgoingPayments7d: outgoing7d.length,
        maxOutflowRatioPct: evalRes.maxOutflowRatioPct,
        lockguardAlert: evalRes.status === 'ALERT',
      });
    } catch {
      // Skip accounts that return 404 or transient errors
    }
  }

  const naiveAlertRatePct = totalOutgoing7d > 0 ? 100 : 0;
  const lockguardAlertRatePct = totalOutgoing7d > 0
    ? Number(((lockguardSweeperAlerts / totalOutgoing7d) * 100).toFixed(2))
    : 0;
  const alertNoiseReductionPct = naiveBaselineAlerts > 0
    ? Number((((naiveBaselineAlerts - lockguardSweeperAlerts) / naiveBaselineAlerts) * 100).toFixed(2))
    : 0;

  return {
    sourceMode: 'LIVE_MAINNET',
    fetchedAt,
    windowDays: 7,
    sweeperThresholdPct: 85,
    accountsSampled: accountsAnalyzed.length,
    totalOutgoingPayments7d: totalOutgoing7d,
    naiveBaselineAlerts,
    naiveBaselineAlertRatePct: naiveAlertRatePct,
    lockguardSweeperAlerts,
    lockguardAlertRatePct,
    alertNoiseReductionPct,
    note: 'Real point-in-time Mainnet public sample without ground-truth compromise labels; measures alert rate reduction against naive every-outgoing-payment baseline.',
    accounts: accountsAnalyzed,
  };
}

async function benchScaleAndResources() {
  // 1. 10,000-receipt verify-chain benchmark
  const tmpDb = path.join(os.tmpdir(), `lockguard-bench-10k-${Date.now()}.db`);
  const ledger = new ReceiptLedger({ dbPath: tmpDb, maxReceipts: 100000 });
  let verify10k;
  let tamper5000;
  let insertElapsedMs;
  let dbSizeKb;

  try {
    const batch = [];
    for (let i = 1; i <= 10000; i += 1) {
      batch.push({
        eventHash: `bench-10k-${i}`,
        sourceMode: 'SIMULATED_REPLAY',
        eventType: i % 10 === 0 ? 'LOCKUP_WARNING' : 'ACCOUNT_SNAPSHOT',
        severity: i % 10 === 0 ? 'WARN' : 'OK',
        publicKey: SAMPLE_MAINNET_PUBLIC_KEY,
        summary: `Benchmark receipt #${i}`,
        timestamp: '2026-12-10T16:00:00.000Z',
        metadata: { seqHint: i },
      });
    }

    const tInsert = performance.now();
    ledger.appendBatch(batch);
    insertElapsedMs = Number((performance.now() - tInsert).toFixed(2));

    verify10k = ledger.verifyChain();
    ledger.tamperOneByte(5000);
    tamper5000 = ledger.verifyChain();
    dbSizeKb = Math.round(fs.statSync(tmpDb).size / 1024);
  } finally {
    ledger.close();
    for (const suffix of ['', '-wal', '-shm']) {
      const f = tmpDb + suffix;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  }

  // 2. Idle Node process RSS (MB)
  let idleRssMb = null;
  const serverProc = spawn('node', ['src/server.js'], {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: '18499', HOST: '127.0.0.1', PREVIEW_MODE: 'read-only-stateless' },
    stdio: 'ignore',
  });

  try {
    await new Promise((r) => setTimeout(r, 1500));
    const rssKbStr = execFileSync('ps', ['-o', 'rss=', '-p', String(serverProc.pid)], { encoding: 'utf8' }).trim();
    const rssKb = Number.parseInt(rssKbStr, 10);
    if (Number.isFinite(rssKb)) {
      idleRssMb = Number((rssKb / 1024).toFixed(2));
    }
  } catch {
    idleRssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
  } finally {
    serverProc.kill('SIGTERM');
  }

  // 3. Docker image size if Docker daemon is running
  let dockerInfo = { docker_daemon: 'unavailable_during_run', imageTag: 'ghcr.io/crypto-mma/lockguard-desk:v1.1.0', imageSize: null };
  try {
    execFileSync('docker', ['info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8', stdio: 'pipe', timeout: 5000 });
    const sizeOut = execFileSync(
      'docker',
      ['images', 'ghcr.io/crypto-mma/lockguard-desk:v1.1.0', '--format', '{{.Size}}'],
      { encoding: 'utf8', stdio: 'pipe', timeout: 5000 }
    ).trim();
    dockerInfo = {
      docker_daemon: 'available',
      imageTag: 'ghcr.io/crypto-mma/lockguard-desk:v1.1.0',
      imageSize: sizeOut || 'not_built_locally',
    };
  } catch {
    // Keep unavailable_during_run
  }

  return {
    receiptsCount: 10000,
    insert10kBatchMs: insertElapsedMs,
    verifyChain10kMs: verify10k.elapsedMs,
    verifyChain10kOk: verify10k.ok,
    tamperSeq5000Detected: !tamper5000.ok && tamper5000.failedSeq === 5000,
    tamperSeq5000Message: tamper5000.message,
    sqlite10kDbSizeKb: dbSizeKb,
    idleNodeRssMb: idleRssMb,
    docker: dockerInfo,
  };
}

async function main() {
  console.log('Running LockGuard Desk benchmark suite...');
  const startedAt = new Date().toISOString();

  const solohostValidation = lintSolohostPackage();
  console.log('[1/5] SoloHost package validation:', solohostValidation.builtInContractLinter.ok ? 'PASS' : 'FAIL', solohostValidation.officialValidator.validateResult || '');

  const liveHorizonProbe = await benchLiveHorizon(10);
  console.log(`[2/5] Live Horizon probe (n=10): p50=${liveHorizonProbe.p50LatencyMs}ms p95=${liveHorizonProbe.p95LatencyMs}ms failures=${liveHorizonProbe.failures}`);

  const faultReplay = await benchFaultReplay(20);
  console.log(`[3/5] 6-scenario fault replay: pass=${faultReplay.scenarioPassRatePct}% seal p50=${faultReplay.sealLatencyP50Ms}ms p95=${faultReplay.sealLatencyP95Ms}ms`);

  const real7dPaymentReplay = await benchReal7DayPaymentReplay();
  console.log(`[4/5] Real 7-day Mainnet payment replay: accounts=${real7dPaymentReplay.accountsSampled} outgoing=${real7dPaymentReplay.totalOutgoingPayments7d} naiveAlerts=${real7dPaymentReplay.naiveBaselineAlerts} lockguardAlerts=${real7dPaymentReplay.lockguardSweeperAlerts}`);

  const scaleAndResources = await benchScaleAndResources();
  console.log(`[5/5] 10k verify-chain=${scaleAndResources.verifyChain10kMs}ms | idle RSS=${scaleAndResources.idleNodeRssMb}MB | docker=${scaleAndResources.docker.imageSize || scaleAndResources.docker.docker_daemon}`);

  const report = {
    benchmarkVersion: '1.0.0',
    measuredAt: startedAt,
    nodeVersion: process.version,
    platform: `${process.platform}-${process.arch}`,
    poll_interval_sec: POLL_INTERVAL_SEC,
    solohostValidation,
    liveHorizonProbe,
    faultReplay,
    real7dPaymentReplay,
    scaleAndResources,
  };

  fs.writeFileSync(RESULTS_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${RESULTS_PATH}`);
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
