// Unified LockGuard Desk Engine:
// - Keeps LIVE_MAINNET ledger strictly separated from SIMULATED_REPLAY ledger
// - Supports background polling of configured WATCH_PUBLIC_KEYS and Node :31400
// - Supports on-demand watch requests from the dashboard UI
// - Enforces zero-secret validation server-side as defense in depth

import { detectSecretMaterial, validatePublicKey } from './guard.js';
import { HorizonClient } from './horizon.js';
import { ReceiptLedger } from './ledger.js';
import { parseHostPort, probeNodeTcp } from './probe.js';
import { runFaultReplay } from './replay.js';
import { computeEventHash, evaluateLockupRules, evaluateSweeperRule, NodeHealthTracker } from './rules.js';
import {
  buildDiscordEmbedPayload,
  buildSamplePreviewReceipt,
  buildTelegramHtmlPayload,
  dispatchWebhook,
} from './webhook.js';

export class LockGuardEngine {
  constructor(config, deps = {}) {
    this.config = config;
    this.horizon = deps.horizon || new HorizonClient({
      baseUrl: config.horizonUrl,
      explorerBase: config.explorerBase,
      pollIntervalSec: config.pollIntervalSec,
      fetchImpl: deps.fetchImpl,
    });

    this.liveLedger = deps.liveLedger || new ReceiptLedger({
      dbPath: config.dbPath,
      maxReceipts: config.maxReceipts,
    });

    // Dedicated in-memory ledger for SIMULATED REPLAY so tamper tests never corrupt live receipts
    this.replayLedger = new ReceiptLedger({
      dbPath: ':memory:',
      maxReceipts: 5000,
    });

    this.nodeTracker = new NodeHealthTracker();
    this.webhookFetch = deps.webhookFetch || deps.fetchImpl;

    this.state = {
      activeMode: 'LIVE_MAINNET', // LIVE_MAINNET | SIMULATED_REPLAY
      currentPublicKey: config.watchPublicKeys[0] || null,
      liveSnapshot: null,
      liveSweeper: { status: 'PROTECTED', anomalyCount: 0, maxOutflowRatioPct: 0, events: [] },
      liveLockupWarnings: [],
      liveNodeProbe: config.isPreviewMode
        ? {
            status: 'READY_SSRF_GUARDED',
            reachable: null,
            host: '',
            port: config.nodePort,
            latencyMs: null,
            checkedAt: null,
            message: 'Enter a public Node Host :31400 above to probe (RFC1918/loopback/IPv6 private ranges blocked).',
          }
        : {
            status: config.nodeProbeEnabled ? (config.nodeHost ? 'PENDING' : 'UNCONFIGURED') : 'DISABLED',
            reachable: null,
            host: config.nodeHost || '',
            port: config.nodePort,
            latencyMs: null,
            checkedAt: null,
            message: config.nodeProbeEnabled
              ? (config.nodeHost ? 'Awaiting first probe.' : 'Enter an optional Node host above or set NODE_HOST in SoloHost.')
              : 'Node :31400 probe disabled (recommended for non-hairpin NAT routers).',
          },
      replayResult: null,
      serverBlockedSecretsCount: 0,
      lastPollAt: null,
    };

    this._pollTimer = null;
  }

  startPolling() {
    if (this.config.isPreviewMode) return;
    if (this.config.watchPublicKeys.length === 0 && (!this.config.nodeProbeEnabled || !this.config.nodeHost)) {
      return;
    }
    const intervalMs = this.config.pollIntervalSec * 1000;
    this._runBackgroundTick().catch(() => {});
    this._pollTimer = setInterval(() => {
      this._runBackgroundTick().catch(() => {});
    }, intervalMs);
    this._pollTimer.unref?.();
  }

  stop() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    try { this.liveLedger.close(); } catch { /* ignore */ }
    try { this.replayLedger.close(); } catch { /* ignore */ }
  }

  async _runBackgroundTick() {
    this.state.lastPollAt = new Date().toISOString();
    for (const rawKey of this.config.watchPublicKeys) {
      const check = validatePublicKey(rawKey);
      if (!check.ok) continue;
      try {
        await this.watchAccount(check.publicKey, { switchMode: false, bypassBackoff: false });
      } catch {
        // Horizon state is automatically marked DEGRADED(Horizon) inside HorizonClient
      }
    }
    if (this.config.nodeProbeEnabled && this.config.nodeHost) {
      await this.probeNode(`${this.config.nodeHost}:${this.config.nodePort}`);
    }
  }

  async _sealAndNotify(ledger, event) {
    const res = ledger.append(event);
    if (res.inserted && this.config.webhookUrl && event.sourceMode === 'LIVE_MAINNET') {
      if (['ALERT', 'WARN'].includes(event.severity)) {
        await dispatchWebhook(this.config.webhookUrl, res.receipt, { fetchImpl: this.webhookFetch });
      }
    }
    return res;
  }

  /**
   * Watches a Pi Mainnet public key live via Horizon API and seals verifiable receipts.
   */
  async watchAccount(rawPublicKey, options = {}) {
    const check = validatePublicKey(rawPublicKey);
    if (!check.ok) {
      if (check.blockedSecret) {
        this.state.serverBlockedSecretsCount += 1;
      }
      const err = new Error(check.message);
      err.status = 400;
      err.code = check.code;
      err.blockedSecret = check.blockedSecret;
      throw err;
    }

    const publicKey = check.publicKey;
    const allowedRecipients = options.allowedRecipients ?? this.config.allowedRecipients;
    const snapshot = await this.horizon.fetchAccountSnapshot(publicKey, {
      bypassBackoff: options.bypassBackoff ?? true,
    });

    const lockupEvents = evaluateLockupRules(snapshot, {
      lockupWarnHours: this.config.lockupWarnHours,
    });
    const sweeperEval = evaluateSweeperRule(snapshot, {
      sweeperThresholdPct: this.config.sweeperThresholdPct,
      allowedRecipients,
    });

    // Seal snapshot receipt (idempotent per key + balance + claimableTotal + latest payment id)
    const latestPayId = snapshot.payments[0]?.id || 'none';
    const snapHash = computeEventHash([
      'LIVE_MAINNET',
      'ACCOUNT_SNAPSHOT',
      publicKey,
      snapshot.availableBalance.toFixed(4),
      snapshot.claimableTotal.toFixed(4),
      latestPayId,
    ]);

    await this._sealAndNotify(this.liveLedger, {
      eventHash: snapHash,
      sourceMode: 'LIVE_MAINNET',
      eventType: 'ACCOUNT_SNAPSHOT',
      severity: 'OK',
      publicKey,
      summary: `${publicKey.slice(0, 6)}...${publicKey.slice(-4)} balance ${snapshot.availableBalance.toFixed(2)} Pi available / ${snapshot.claimableTotal.toFixed(2)} Pi claimable`,
      timestamp: snapshot.fetchedAt,
      explorerUrl: snapshot.explorerAccountUrl,
      metadata: {
        availableBalance: snapshot.availableBalance,
        claimableTotal: snapshot.claimableTotal,
        claimableCount: snapshot.claimableBalances.length,
        recentPaymentsCount: snapshot.payments.length,
      },
    });

    for (const ev of lockupEvents) {
      await this._sealAndNotify(this.liveLedger, ev);
    }

    for (const ev of sweeperEval.events) {
      await this._sealAndNotify(this.liveLedger, ev);
    }

    if (options.switchMode !== false) {
      this.state.activeMode = 'LIVE_MAINNET';
    }
    this.state.currentPublicKey = publicKey;
    this.state.liveSnapshot = snapshot;
    this.state.liveLockupWarnings = lockupEvents;
    this.state.liveSweeper = sweeperEval;

    if (options.nodeTarget) {
      await this.probeNode(options.nodeTarget);
    }

    return this.getDashboardState();
  }

  /**
   * Probes a Node TCP :31400 target with preview-mode SSRF enforcement.
   */
  async probeNode(rawTarget) {
    const secretCheck = detectSecretMaterial(rawTarget);
    if (secretCheck.isSecret) {
      this.state.serverBlockedSecretsCount += 1;
      const err = new Error(secretCheck.reason);
      err.status = 400;
      err.code = secretCheck.code;
      err.blockedSecret = true;
      throw err;
    }

    const parsed = parseHostPort(rawTarget, this.config.nodePort);
    const enabled = this.config.isPreviewMode ? true : this.config.nodeProbeEnabled;
    const result = await probeNodeTcp({
      host: parsed.host,
      port: parsed.port,
      isPreviewMode: this.config.isPreviewMode,
      enabled,
    });

    this.state.liveNodeProbe = result;
    const nodeEvents = this.nodeTracker.evaluate(result, { sourceMode: 'LIVE_MAINNET' });
    for (const ev of nodeEvents) {
      await this._sealAndNotify(this.liveLedger, ev);
    }
    return result;
  }

  /**
   * Runs the deterministic 6-scenario SIMULATED REPLAY harness in the isolated replay ledger.
   */
  async triggerFaultReplay() {
    const result = await runFaultReplay(this.replayLedger, {
      publicKey: this.state.currentPublicKey || this.config.samplePublicKey,
      lockupWarnHours: this.config.lockupWarnHours,
      sweeperThresholdPct: this.config.sweeperThresholdPct,
      includeTamperCheck: false,
    });
    this.state.activeMode = 'SIMULATED_REPLAY';
    this.state.replayResult = result;
    return this.getDashboardState();
  }

  /**
   * Mutates 1 byte inside the SIMULATED REPLAY SQLite ledger and runs verifyChain().
   */
  async tamperReplayLedger(seq = null) {
    if (this.replayLedger.count() === 0) {
      await this.triggerFaultReplay();
    }
    const targetSeq = seq ?? this.replayLedger.count();
    const tamper = this.replayLedger.tamperOneByte(targetSeq);
    const verification = this.replayLedger.verifyChain();
    this.state.activeMode = 'SIMULATED_REPLAY';
    if (this.state.replayResult) {
      this.state.replayResult.verification = verification;
      this.state.replayResult.receipts = this.replayLedger.list({ limit: 50, order: 'desc' });
    }
    return {
      tamper,
      verification,
      state: this.getDashboardState(),
    };
  }

  /**
   * Resets the SIMULATED REPLAY ledger cleanly (live ledger untouched).
   */
  resetReplay() {
    this.replayLedger.reset();
    this.state.replayResult = null;
    this.state.activeMode = 'LIVE_MAINNET';
    return this.getDashboardState();
  }

  getLedgerForMode(mode) {
    return mode === 'SIMULATED_REPLAY' ? this.replayLedger : this.liveLedger;
  }

  verifyLedger(mode = this.state.activeMode) {
    return this.getLedgerForMode(mode).verifyChain();
  }

  exportLedger(format = 'json', mode = this.state.activeMode) {
    return this.getLedgerForMode(mode).exportData(format);
  }

  /**
   * Builds Discord embed and Telegram HTML alert payload previews from an actual
   * receipt in the caller's live or replay ledger. When the selected ledger has no
   * receipts yet, returns a clearly tagged SIMULATED_REPLAY sample alert receipt
   * without mutating either ledger. Never exposes WEBHOOK_URL or secrets.
   */
  getWebhookPreview({ source = null, seq = null } = {}) {
    const normSource = source ? String(source).trim().toLowerCase() : null;
    if (normSource && !['live', 'live_mainnet', 'replay', 'simulated_replay'].includes(normSource)) {
      const err = new Error('Invalid source parameter. Use "live" or "replay".');
      err.status = 400;
      err.code = 'INVALID_SOURCE';
      throw err;
    }

    let targetLedger;
    if (normSource === 'live' || normSource === 'live_mainnet') {
      targetLedger = this.liveLedger;
    } else if (normSource === 'replay' || normSource === 'simulated_replay') {
      targetLedger = this.replayLedger;
    } else {
      const activeLedger = this.getLedgerForMode(this.state.activeMode);
      if (activeLedger.count() > 0) {
        targetLedger = activeLedger;
      } else {
        targetLedger = activeLedger === this.liveLedger ? this.replayLedger : this.liveLedger;
      }
    }

    let receipt = null;
    let isSampleFallback = false;

    if (seq !== null && seq !== undefined && seq !== '') {
      const seqNum = Number(seq);
      if (!Number.isInteger(seqNum) || seqNum < 1) {
        const err = new Error('Invalid seq parameter. Must be a positive integer.');
        err.status = 400;
        err.code = 'INVALID_SEQ';
        throw err;
      }
      receipt = targetLedger.getBySeq(seqNum);
      if (!receipt) {
        const err = new Error(`Receipt seq #${seqNum} not found in selected ledger.`);
        err.status = 404;
        err.code = 'RECEIPT_NOT_FOUND';
        throw err;
      }
    } else {
      const latest = targetLedger.list({ limit: 1, order: 'desc' });
      if (latest.length > 0) {
        receipt = latest[0];
      } else {
        isSampleFallback = true;
        receipt = buildSamplePreviewReceipt({
          publicKey: this.state.currentPublicKey || this.config.samplePublicKey,
          explorerBase: this.config.explorerBase,
        });
      }
    }

    return {
      sourceMode: receipt.sourceMode,
      isSampleFallback,
      receipt: {
        seq: receipt.seq,
        eventType: receipt.eventType,
        severity: receipt.severity,
        summary: receipt.summary,
        explorerUrl: receipt.explorerUrl || null,
        currHash: receipt.currHash,
        prevHash: receipt.prevHash,
        createdAt: receipt.createdAt,
      },
      payloads: {
        discord: buildDiscordEmbedPayload(receipt),
        telegram: buildTelegramHtmlPayload(receipt),
      },
    };
  }

  getDashboardState() {
    const mode = this.state.activeMode;
    const isReplay = mode === 'SIMULATED_REPLAY' && this.state.replayResult !== null;
    const activeLedger = isReplay ? this.replayLedger : this.liveLedger;
    const verification = activeLedger.verifyChain();
    const receipts = activeLedger.list({ limit: 50, order: 'desc' });

    return {
      mode: isReplay ? 'SIMULATED_REPLAY' : 'LIVE_MAINNET',
      runtime: {
        previewMode: this.config.previewMode,
        isPreviewMode: this.config.isPreviewMode,
        pollIntervalSec: this.config.pollIntervalSec,
        lockupWarnHours: this.config.lockupWarnHours,
        sweeperThresholdPct: this.config.sweeperThresholdPct,
        sweeperWindowMinutes: this.config.sweeperWindowMinutes ?? 60,
        webhookConfigured: Boolean(this.config.webhookUrl),
        nodeProbeEnabled: this.config.nodeProbeEnabled,
        samplePublicKey: this.config.samplePublicKey,
        explorerBase: this.config.explorerBase,
        persistence: this.config.isPreviewMode ? '0 bytes on disk (stateless in-memory)' : 'SQLite named volume (/data/lockguard.db)',
      },
      horizon: isReplay ? this.state.replayResult.horizonHealth : this.horizon.getHealth(),
      snapshot: isReplay ? this.state.replayResult.snapshot : this.state.liveSnapshot,
      sweeper: isReplay ? this.state.replayResult.sweeper : this.state.liveSweeper,
      lockupWarnings: isReplay ? [] : this.state.liveLockupWarnings,
      nodeProbe: isReplay ? this.state.replayResult.nodeProbe : this.state.liveNodeProbe,
      replayScenarios: isReplay ? this.state.replayResult.scenarios : [],
      verification,
      receipts,
      counts: {
        liveReceipts: this.liveLedger.count(),
        replayReceipts: this.replayLedger.count(),
        serverBlockedSecrets: this.state.serverBlockedSecretsCount,
      },
    };
  }
}
