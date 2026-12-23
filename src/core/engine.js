// Unified LockGuard Desk Engine:
// - Keeps LIVE_MAINNET ledger strictly separated from SIMULATED_REPLAY ledger
// - Polls every monitored wallet in the background: WATCH_PUBLIC_KEYS from settings plus wallets
//   entered on the screen (stored as public addresses, so they survive a restart)
// - Read-only preview never stores or polls a visitor's wallet
// - Enforces zero-secret validation server-side as defense in depth

import crypto from 'node:crypto';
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
import { WatchStore } from './watchlist.js';

const MAX_SCREEN_WALLETS = 10;
// Three Horizon requests per wallet and check, inside the 101 requests/min limit.
const MIN_SEC_PER_WALLET = 4;
// Drain and unlock alerts that fail are tried once per poll, this many times in total.
const MAX_WEBHOOK_ATTEMPTS = 10;
// A webhook that did not answer in time may still have the message, so it gets one more try only.
const MAX_WEBHOOK_TIMEOUTS = 2;
const IDLE_SWEEPER = { status: 'PROTECTED', anomalyCount: 0, maxOutflowRatioPct: 0, events: [] };

function httpError(message, status, code) {
  return Object.assign(new Error(message), { status, code });
}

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

    const settingsChecks = config.watchPublicKeys.map((raw) => validatePublicKey(raw));
    this.settingsKeys = new Set(settingsChecks.filter((c) => c.ok).map((c) => c.publicKey));
    this.invalidSettingsKeys = settingsChecks.filter((c) => !c.ok).length;
    this.watchStore = config.isPreviewMode ? null : new WatchStore(this.liveLedger.db);
    this.screenKeys = new Set(this.watchStore?.list() ?? []);
    this.walletRecords = new Map(); // publicKey -> latest check result

    this.webhookStatus = { lastAttemptAt: null, lastOk: null, lastError: null };
    this.bootId = crypto.randomBytes(4).toString('hex');
    this.revision = 0;
    this._revisionWaiters = new Set();
    this._notifyQueue = Promise.resolve();
    this._undelivered = []; // { receipt, attempt, timeouts } waiting for the next poll
    this._stoppedAtSeq = new Map(); // publicKey -> last receipt sealed before Stop, sent no more

    this.state = {
      activeMode: 'LIVE_MAINNET', // LIVE_MAINNET | SIMULATED_REPLAY
      currentPublicKey: config.isPreviewMode
        ? null
        : ([...this.screenKeys].at(-1) ?? [...this.settingsKeys][0] ?? null),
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

  /** Every wallet the server keeps checking: settings first, then wallets entered on the screen. */
  monitoredKeys() {
    if (this.config.isPreviewMode) return [];
    return [...new Set([...this.settingsKeys, ...this.screenKeys])];
  }

  effectivePollSec() {
    return Math.max(this.config.pollIntervalSec, this.monitoredKeys().length * MIN_SEC_PER_WALLET);
  }

  startPolling() {
    if (this.config.isPreviewMode || this._polling) return;
    this._polling = true;
    const loop = async () => {
      const startedMs = Date.now();
      await this._runBackgroundTick().catch(() => {});
      if (!this._polling) return;
      const waitMs = Math.max(1000, this.effectivePollSec() * 1000 - (Date.now() - startedMs));
      this._pollTimer = setTimeout(loop, waitMs);
      this._pollTimer.unref?.();
    };
    loop();
  }

  stop() {
    this._polling = false;
    clearTimeout(this._pollTimer);
    this._bumpRevision();
    try { this.liveLedger.close(); } catch { /* ignore */ }
    try { this.replayLedger.close(); } catch { /* ignore */ }
  }

  async _runBackgroundTick() {
    this.state.lastPollAt = new Date().toISOString();
    for (const { receipt, ...tries } of this._undelivered.splice(0)) this._queueNotify(receipt, tries);
    for (const publicKey of this.monitoredKeys()) {
      try {
        await this._checkWallet(publicKey, { bypassBackoff: false, background: true });
      } catch {
        // The failure is kept on the wallet record and shown on the screen
      }
    }
    if (this.config.nodeProbeEnabled && this.config.nodeHost) {
      await this.probeNode(`${this.config.nodeHost}:${this.config.nodePort}`);
    }
  }

  _bumpRevision() {
    this.revision += 1;
    for (const wake of this._revisionWaiters) wake();
    this._revisionWaiters.clear();
  }

  revisionId() {
    return `${this.bootId}-${this.revision}`;
  }

  /** Resolves as soon as the revision differs from `since`, or after timeoutMs. */
  waitForRevision(since, timeoutMs) {
    if (since !== this.revisionId()) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this._revisionWaiters.delete(done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      this._revisionWaiters.add(done);
    });
  }

  _isStopped(receipt) {
    return receipt.seq <= (this._stoppedAtSeq.get(receipt.publicKey) ?? 0);
  }

  async _notify(receipt, { attempt = 1, timeouts = 0 }) {
    if (!this.config.webhookUrl || receipt.sourceMode !== 'LIVE_MAINNET') return;
    if (!['ALERT', 'WARN'].includes(receipt.severity)) return;
    if (this._isStopped(receipt)) return;
    // A late "node down" would be wrong once the node is back, so it keeps its one quick retry only
    const isRetriedLater = receipt.eventType !== 'NODE_DOWN';
    const result = await dispatchWebhook(this.config.webhookUrl, receipt, {
      fetchImpl: this.webhookFetch,
      maxRetries: isRetriedLater ? 0 : 1,
    });
    const timeoutsSoFar = timeouts + (result.isTimeout ? 1 : 0);
    if (!result.sent && isRetriedLater && !this._isStopped(receipt)
      && attempt < MAX_WEBHOOK_ATTEMPTS && timeoutsSoFar < MAX_WEBHOOK_TIMEOUTS) {
      this._undelivered.push({ receipt, attempt: attempt + 1, timeouts: timeoutsSoFar });
    }
    this.webhookStatus = {
      lastAttemptAt: new Date().toISOString(),
      lastOk: result.sent,
      lastError: result.sent ? null : result.error,
    };
    this._bumpRevision();
  }

  _queueNotify(receipt, tries = {}) {
    this._notifyQueue = this._notifyQueue.then(() => this._notify(receipt, tries)).catch(() => {});
  }

  _sealAndNotify(ledger, event) {
    const res = ledger.append(event);
    if (res.inserted) this._queueNotify(res.receipt);
    return res;
  }

  /**
   * Reads one wallet from Horizon, seals its receipts and stores the result for the screen.
   * Webhook calls are queued so a slow endpoint delays neither the screen nor the next check.
   */
  async _checkWallet(publicKey, { bypassBackoff, allowedRecipients, notify = true, background = false }) {
    // The user may stop watching while a background check is on its way
    const isDropped = () => background && !this.monitoredKeys().includes(publicKey);
    let snapshot;
    try {
      snapshot = await this.horizon.fetchAccountSnapshot(publicKey, { bypassBackoff });
    } catch (err) {
      if (isDropped()) return;
      const record = this.walletRecords.get(publicKey);
      this.walletRecords.set(publicKey, { ...record, lastError: err.message });
      this._bumpRevision();
      throw err;
    }
    if (isDropped()) return;

    const lockupWarnings = evaluateLockupRules(snapshot, {
      lockupWarnHours: this.config.lockupWarnHours,
    });
    const sweeper = evaluateSweeperRule(snapshot, {
      sweeperThresholdPct: this.config.sweeperThresholdPct,
      allowedRecipients: allowedRecipients ?? this.config.allowedRecipients,
    });

    // Snapshot receipt is idempotent per key + balance + claimableTotal + latest payment id
    const snapHash = computeEventHash([
      'LIVE_MAINNET',
      'ACCOUNT_SNAPSHOT',
      publicKey,
      snapshot.availableBalance.toFixed(4),
      snapshot.claimableTotal.toFixed(4),
      snapshot.payments[0]?.id || 'none',
    ]);
    const snapshotEvent = {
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
    };

    const inserted = [snapshotEvent, ...lockupWarnings, ...sweeper.events]
      .map((ev) => this.liveLedger.append(ev))
      .filter((res) => res.inserted);
    if (inserted.some(({ receipt }) => receipt.eventType === 'SWEEPER_ALERT')) {
      this.state.activeMode = 'LIVE_MAINNET'; // a real drain must not hide behind an open sample alert
    }

    this.walletRecords.set(publicKey, {
      snapshot,
      sweeper,
      lockupWarnings,
      lastOkMs: Date.now(),
      lastError: null,
    });
    this._bumpRevision();

    if (notify) {
      for (const { receipt } of inserted) this._queueNotify(receipt);
    }
  }

  /**
   * Shows a wallet on the screen and, outside preview mode, keeps watching it from now on.
   * `persist: false` is a one-time look (used for the sample wallet) and never sends a webhook.
   */
  async watchAccount(rawPublicKey, options = {}) {
    const check = validatePublicKey(rawPublicKey);
    if (!check.ok) {
      if (check.blockedSecret) {
        this.state.serverBlockedSecretsCount += 1;
      }
      const err = httpError(check.message, 400, check.code);
      err.blockedSecret = check.blockedSecret;
      throw err;
    }

    const { publicKey } = check;
    const persist = !this.config.isPreviewMode && options.persist !== false;
    if (persist && !this.screenKeys.has(publicKey) && !this.settingsKeys.has(publicKey)
      && this.screenKeys.size >= MAX_SCREEN_WALLETS) {
      throw httpError(`You can watch up to ${MAX_SCREEN_WALLETS} wallets from this screen. Stop one first.`, 409, 'WATCHLIST_FULL');
    }

    try {
      await this._checkWallet(publicKey, {
        bypassBackoff: options.bypassBackoff ?? true,
        allowedRecipients: options.allowedRecipients,
        notify: persist || this.monitoredKeys().includes(publicKey),
      });
    } catch (err) {
      // Horizon being down must not stop a valid wallet from being watched; polling retries it.
      if (!persist || !err.degraded) {
        if (!this.monitoredKeys().includes(publicKey) && publicKey !== this.state.currentPublicKey) {
          this.walletRecords.delete(publicKey);
        }
        throw err;
      }
    }

    if (persist && !this.settingsKeys.has(publicKey)) {
      this.watchStore.add(publicKey);
      this.screenKeys.delete(publicKey);
      this.screenKeys.add(publicKey);
    }
    if (options.switchMode !== false) {
      this.state.activeMode = 'LIVE_MAINNET';
    }
    this._showWallet(publicKey);

    if (options.nodeTarget) {
      await this.probeNode(options.nodeTarget);
    }

    return this.getDashboardState();
  }

  _showWallet(publicKey) {
    const previous = this.state.currentPublicKey;
    this.state.currentPublicKey = publicKey;
    if (previous && previous !== publicKey && !this.monitoredKeys().includes(previous)) {
      this.walletRecords.delete(previous);
    }
    this._bumpRevision();
  }

  /** Stops watching a wallet that was entered on the screen. */
  unwatchAccount(rawPublicKey) {
    const { publicKey } = validatePublicKey(rawPublicKey);
    if (publicKey && this.settingsKeys.has(publicKey)) {
      throw httpError('This wallet is set in WATCH_PUBLIC_KEYS. Remove it in the SoloHost settings.', 409, 'SET_IN_SETTINGS');
    }
    if (!publicKey || !this.watchStore?.remove(publicKey)) {
      throw httpError('This wallet is not being watched.', 404, 'NOT_WATCHED');
    }
    this.screenKeys.delete(publicKey);
    this.walletRecords.delete(publicKey);
    this._stoppedAtSeq.set(publicKey, this.liveLedger.list({ limit: 1, order: 'desc' })[0]?.seq ?? 0);
    this._undelivered = this._undelivered.filter(({ receipt }) => !this._isStopped(receipt));
    if (this.state.currentPublicKey === publicKey) {
      this.state.currentPublicKey = this.monitoredKeys().at(-1) ?? null;
    }
    this._bumpRevision();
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
    this._bumpRevision();
    const nodeEvents = this.nodeTracker.evaluate(result, { sourceMode: 'LIVE_MAINNET' });
    for (const ev of nodeEvents) {
      this._sealAndNotify(this.liveLedger, ev);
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

  _describeWallet(publicKey) {
    const record = this.walletRecords.get(publicKey) ?? {};
    const ageMs = record.lastOkMs ? Date.now() - record.lastOkMs : null;
    const staleAfterMs = (this.effectivePollSec() * 2 + 15) * 1000;
    let check = 'OK';
    if (record.lastError) check = 'FAILED';
    else if (ageMs === null) check = 'PENDING';
    else if (ageMs > staleAfterMs) check = 'STALE';
    const drain = record.sweeper?.status === 'ALERT' ? record.sweeper.peakWindow : null;

    return {
      publicKey,
      monitored: this.monitoredKeys().includes(publicKey),
      source: this.settingsKeys.has(publicKey) ? 'settings' : (this.screenKeys.has(publicKey) ? 'screen' : null),
      check,
      lastError: record.lastError ?? null,
      lastOkAgeMs: ageMs,
      staleAfterMs,
      drain: drain && {
        outflowTotalPi: drain.outflowTotalPi,
        ratioPct: drain.ratioPct,
        windowEnd: drain.windowEnd,
      },
    };
  }

  /** What is really being watched right now. Every status text on the screen comes from this. */
  getWatchStatus() {
    const current = this.state.currentPublicKey;
    return {
      revision: this.revisionId(),
      isPreviewMode: this.config.isPreviewMode,
      pollIntervalSec: this.effectivePollSec(),
      current: current ? this._describeWallet(current) : null,
      wallets: this.monitoredKeys().map((key) => this._describeWallet(key)),
      invalidSettingsKeys: this.config.isPreviewMode ? 0 : this.invalidSettingsKeys,
      webhook: {
        configured: Boolean(this.config.webhookUrl),
        ...this.webhookStatus,
        waitingForRetry: this._undelivered.length,
      },
    };
  }

  getDashboardState() {
    const live = this.walletRecords.get(this.state.currentPublicKey) ?? {};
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
      watch: this.getWatchStatus(),
      snapshot: isReplay ? this.state.replayResult.snapshot : (live.snapshot ?? null),
      sweeper: isReplay ? this.state.replayResult.sweeper : (live.sweeper ?? IDLE_SWEEPER),
      lockupWarnings: isReplay ? [] : (live.lockupWarnings ?? []),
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
