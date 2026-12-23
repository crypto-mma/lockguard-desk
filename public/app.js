// LockGuard Desk - Stitch v2 Obsidian Unlock SPA Controller
// Instant 0ms first paint from verified Pi Mainnet snapshot, live background
// refresh against api.mainnet.minepi.com Horizon, local 0-byte secret guard,
// watch status that updates without a reload, readiness ring from real checks, filterable
// Tracked Claimable Balances table, inline SVG 60m sweeper chart, and
// zero-network WebCrypto SHA-256 receipt verification.

(function () {
  const guard = window.LockGuardClientGuard;
  const sampleHelper = window.LockGuardSampleSnapshot;
  const guardStatus = window.LockGuardStatus;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DEMO_TEST_MNEMONIC = 'abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual';
  const PAGE_TITLE = document.title;
  const RING_CIRCUMFERENCE = 2 * Math.PI * 15.5; // 97.3894

  const SVG_CHECK_FILLED = '<svg class="readiness-icon is-done" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.2 14.2L6.6 12l1.4-1.4 2.8 2.8 5.8-5.8L18 9l-7.2 7.2z"></path></svg>';
  const SVG_WARN_TRIANGLE = '<svg class="readiness-icon is-warn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';

  const SVG_NOT_DONE = '<svg class="readiness-icon is-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle></svg>';

  const els = {
    brandHomeLink: document.getElementById('brand-home-link'),
    topbarStatusDot: document.getElementById('topbar-status-dot'),
    topbarStatusText: document.getElementById('topbar-status-text'),
    topbarWalletPill: document.getElementById('topbar-wallet-pill'),
    topbarWalletKey: document.getElementById('topbar-wallet-key'),
    armRescueBtn: document.getElementById('arm-rescue-btn'),
    navTabs: Array.from(document.querySelectorAll('.nav-tab')),
    panels: {
      rescue: document.getElementById('panel-rescue'),
      checklist: document.getElementById('panel-checklist'),
      lab: document.getElementById('panel-lab'),
    },

    alertStrip: document.getElementById('global-alert-strip'),
    alertTag: document.getElementById('global-alert-tag'),
    alertMsg: document.getElementById('global-alert-message'),
    alertReturnLiveBtn: document.getElementById('alert-return-live-btn'),
    alertDismiss: document.getElementById('global-alert-dismiss'),

    // Obsidian Hero Stage
    heroStage: document.getElementById('lockups'),
    heroEyebrowLabel: document.getElementById('hero-eyebrow-label'),
    heroGuardPill: document.getElementById('hero-guard-pill'),
    heroGuardText: document.getElementById('hero-guard-text'),
    countdownKicker: document.getElementById('countdown-kicker'),
    countdownClock: document.getElementById('countdown-clock'),
    heroUnlockAmount: document.getElementById('hero-unlock-amount'),
    heroWalletLabel: document.getElementById('hero-wallet-label'),
    explorerLink: document.getElementById('explorer-account-link'),
    heroAvailPi: document.getElementById('hero-avail-pi'),
    timelineTiles: Array.from(document.querySelectorAll('#rescue-timeline-rail .timeline-tile')),
    heroTelemetryDot: document.getElementById('hero-telemetry-dot'),
    heroTelemetryText: document.getElementById('hero-telemetry-text'),
    heroSparklinePoly: document.getElementById('hero-sparkline-poly'),
    dryRunBtn: document.getElementById('dry-run-btn'),
    inspectReceiptBtn: document.getElementById('inspect-receipt-btn'),
    quickWatchForm: document.getElementById('quick-watch-form'),
    watchedWallets: document.getElementById('watched-wallets'),
    channelNotice: document.getElementById('alert-channel-notice'),
    quickKeyInput: document.getElementById('quick-key-input'),
    quickWatchSubmit: document.getElementById('quick-watch-submit'),
    quickSampleBtn: document.getElementById('quick-sample-btn'),
    quickGuardHint: document.getElementById('quick-guard-hint'),

    // Readiness Card (Right 5 cols)
    readinessRing: document.getElementById('readiness-ring'),
    readinessScoreText: document.getElementById('readiness-score-text'),
    readinessBadge: document.getElementById('readiness-badge'),
    readinessRows: document.getElementById('readiness-rows'),

    // Lower Tracked Claimable Balances Card
    tranchesTitle: document.getElementById('tranches-title'),
    filterAllBtn: document.getElementById('filter-all-btn'),
    filterPriorityBtn: document.getElementById('filter-priority-btn'),
    filterUpcomingBtn: document.getElementById('filter-upcoming-btn'),
    filterClaimableBtn: document.getElementById('filter-claimable-btn'),
    filterButtons: Array.from(document.querySelectorAll('#tranche-filters .filter-pill')),
    next7dAmount: document.getElementById('next-7d-amount'),
    tranchesTbody: document.getElementById('tranches-tbody'),

    // Tab 2: Checklist
    checklistScoreBadge: document.getElementById('checklist-score-badge'),
    checklistRunReplayBtn: document.getElementById('checklist-run-replay-btn'),
    interactiveChecklist: document.getElementById('interactive-checklist'),
    watchForm: document.getElementById('watch-form'),
    keyInput: document.getElementById('public-key-input'),
    guardHint: document.getElementById('secret-guard-hint'),
    watchBtn: document.getElementById('watch-account-btn'),
    sampleBtn: document.getElementById('sample-watch-btn'),
    checklistTestSeedBtn: document.getElementById('checklist-test-seed-btn'),
    wakeupHint: document.getElementById('watch-wakeup-hint'),
    summaryAvailablePi: document.getElementById('summary-available-pi'),
    summaryClaimablePi: document.getElementById('summary-claimable-pi'),
    summaryReadyCount: document.getElementById('summary-ready-count'),
    scheduleExplorerLink: document.getElementById('schedule-explorer-link'),
    fullClaimsSubtitle: document.getElementById('full-claims-subtitle'),
    fullClaimsTotal: document.getElementById('full-claims-total'),
    fullClaimsTbody: document.getElementById('full-claims-tbody'),

    // Tab 3: Sweeper Risk Lab
    modeLiveBtn: document.getElementById('mode-live-btn'),
    modeReplayBtn: document.getElementById('mode-replay-btn'),
    replayBtn: document.getElementById('fault-replay-btn'),
    resetReplayBtn: document.getElementById('reset-replay-btn'),
    sweeperHeadline: document.getElementById('sweeper-status-headline'),
    sweeperBadge: document.getElementById('sweeper-status-badge'),
    sweeperDetailLine: document.getElementById('sweeper-detail-line'),
    sweeperChartFig: document.getElementById('sweeper-window-chart'),
    sweeperChartSvg: document.getElementById('sweeper-chart-svg'),
    sweeperChartCap: document.getElementById('sweeper-chart-cap'),

    apNotice: document.getElementById('alert-preview-notice'),
    apTabs: Array.from(document.querySelectorAll('.lg-ap-tabs button[role="tab"]')),
    apMessage: document.getElementById('ap-panel-message'),
    apReceipt: document.getElementById('ap-panel-receipt'),

    ledgerModeLabel: document.getElementById('ledger-mode-label'),
    chainBadge: document.getElementById('chain-status-badge'),
    verifyBtn: document.getElementById('verify-chain-btn'),
    tamperBtn: document.getElementById('tamper-test-btn'),
    exportCsvBtn: document.getElementById('export-csv-btn'),
    exportJsonBtn: document.getElementById('export-json-btn'),
    ledgerTbody: document.getElementById('ledger-tbody'),

    seedBlocksStat: document.getElementById('seed-blocks-stat'),
    testSeedBlockBtn: document.getElementById('test-seed-block-btn'),
    nodeProbeForm: document.getElementById('node-probe-form'),
    nodeInput: document.getElementById('node-host-input'),
    nodeProbeBtn: document.getElementById('node-probe-btn'),
    nodeHint: document.getElementById('node-host-hint'),
    nodeBadge: document.getElementById('node-status-badge'),
    nodeValue: document.getElementById('node-latency-value'),
    nodeMeta: document.getElementById('node-probe-meta'),
    nodeDetail: document.getElementById('node-probe-detail'),
    runtimeModeDetail: document.getElementById('runtime-mode-detail'),
    horizonText: document.getElementById('horizon-status-text'),
    labSoakSummary: document.getElementById('lab-soak-summary'),

    footerLabBtn: document.getElementById('footer-lab-btn'),
    footerPrivacy: document.getElementById('footer-privacy-link'),
    footerTerms: document.getElementById('footer-terms-link'),
    modal: document.getElementById('info-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    modalClose: document.getElementById('modal-close-btn'),

    toast: document.getElementById('toast'),
    toastMsg: document.getElementById('toast-msg'),
  };

  let appState = null;
  let localBlockedCount = 0;
  let countdownTimer = null;
  let activeUnlockEpoch = null;
  let activePreviewTab = 'discord';
  let activePreviewReceipt = null;
  let activeTrancheFilter = 'all';
  let liveRefreshStatus = 'syncing'; // syncing | live | fallback
  let toastTimer = null;

  // Last watch status from the server and when it arrived (null until the first answer)
  let watchStatus = null;
  let watchStatusAtMs = 0;
  let connectionLost = false;
  let shownDrainIds = '';
  let dismissedDrainIds = '';
  let isDrainOnStrip = false;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shortKey(k) {
    const s = String(k || '');
    if (s.length <= 14) return s;
    return `${s.slice(0, 6)}...${s.slice(-4)}`;
  }

  function shortHash(h) {
    if (!h || h.length < 16) return String(h || '');
    return `${h.slice(0, 8)}...${h.slice(-6)}`;
  }

  function shortTrancheId(id) {
    const clean = String(id || '').replace(/^0{8}/, '');
    if (clean.length <= 10) return clean.toUpperCase() || 'BAL';
    return `${clean.slice(0, 6).toUpperCase()}..${clean.slice(-4).toUpperCase()}`;
  }

  function formatNumber(n) {
    const val = Number(n) || 0;
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatSmallPi(n) {
    const val = Number(n) || 0;
    if (val === 0) return '0.00';
    if (val < 1) return val.toFixed(3);
    return formatNumber(val);
  }

  function formatDuration(sec) {
    if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) return '00:00:00';
    const days = Math.floor(sec / 86400);
    const hrs = Math.floor((sec % 86400) / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const secs = Math.floor(sec % 60);
    const pad = (x) => String(x).padStart(2, '0');
    if (days > 0) {
      return `${days}d ${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }

  function formatUtcCompact(isoOrEpochSec) {
    const dt = typeof isoOrEpochSec === 'number'
      ? new Date(isoOrEpochSec * 1000)
      : new Date(isoOrEpochSec);
    if (Number.isNaN(dt.getTime())) return '';
    const mon = MONTHS[dt.getUTCMonth()];
    const day = String(dt.getUTCDate()).padStart(2, '0');
    const yr = dt.getUTCFullYear();
    const hh = String(dt.getUTCHours()).padStart(2, '0');
    const mm = String(dt.getUTCMinutes()).padStart(2, '0');
    const nowYr = new Date().getUTCFullYear();
    if (yr !== nowYr) {
      return `${mon} ${day}, ${yr} ${hh}:${mm} UTC`;
    }
    return `${mon} ${day}, ${hh}:${mm} UTC`;
  }

  function formatShortUtc(isoOrEpochSec) {
    const dt = typeof isoOrEpochSec === 'number'
      ? new Date(isoOrEpochSec * 1000)
      : new Date(isoOrEpochSec);
    if (Number.isNaN(dt.getTime())) return '';
    const mon = MONTHS[dt.getUTCMonth()];
    const day = dt.getUTCDate();
    const yr = dt.getUTCFullYear();
    const hh = String(dt.getUTCHours()).padStart(2, '0');
    const mm = String(dt.getUTCMinutes()).padStart(2, '0');
    return `${mon} ${day}, ${yr} ${hh}:${mm} UTC`;
  }

  function formatUtcHm(isoOrMs) {
    const dt = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
    if (Number.isNaN(dt.getTime())) return '';
    const hh = String(dt.getUTCHours()).padStart(2, '0');
    const mm = String(dt.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm} UTC`;
  }

  function formatHumanWait(seconds) {
    if (seconds <= 0) return 'Ready';
    if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m`;
    const hours = Math.floor(seconds / 3600);
    if (hours < 24) {
      const remMin = Math.floor((seconds % 3600) / 60);
      return remMin > 0 ? `${hours}h ${remMin}m` : `${hours}h`;
    }
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (days >= 60) {
      const months = Math.round(days / 30);
      return `${months} mo`;
    }
    return remHours === 0 ? `${days}d` : `${days}d ${remHours}h`;
  }

  function showToast(msg) {
    if (!els.toast || !els.toastMsg) return;
    els.toastMsg.textContent = msg;
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 3600);
  }

  async function lgSha256Hex(str) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // 3-Tab Navigation
  function setActiveNav(navKey, { scroll = true } = {}) {
    if (!els.panels[navKey]) return;
    for (const tab of els.navTabs) {
      const isActive = tab.dataset.nav === navKey;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
    }
    for (const [key, panel] of Object.entries(els.panels)) {
      panel.hidden = key !== navKey;
    }
    if (scroll) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  for (const tab of els.navTabs) {
    tab.addEventListener('click', () => setActiveNav(tab.dataset.nav));
  }

  if (els.brandHomeLink) {
    els.brandHomeLink.addEventListener('click', (ev) => {
      ev.preventDefault();
      setActiveNav('rescue');
    });
  }

  if (els.topbarWalletPill) {
    els.topbarWalletPill.addEventListener('click', () => {
      setActiveNav('rescue', { scroll: false });
      els.quickKeyInput.focus();
    });
  }

  if (els.armRescueBtn) {
    els.armRescueBtn.addEventListener('click', () => {
      setActiveNav('checklist');
      const amt = appState?.snapshot?.nextUnlock?.amount;
      const msg = amt
        ? `Checklist opened for your next unlock (${formatNumber(amt)} Pi).`
        : 'Unlock checklist opened.';
      showToast(msg);
    });
  }

  if (els.inspectReceiptBtn) {
    els.inspectReceiptBtn.addEventListener('click', () => {
      setActiveNav('lab', { scroll: false });
      const target = document.getElementById('alert-preview');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast('SHA-256 Receipt Inspector opened (local WebCrypto, 0 network calls).');
    });
  }

  if (els.footerLabBtn) {
    els.footerLabBtn.addEventListener('click', () => setActiveNav('lab'));
  }

  // Alerts & Local 0-Byte Secret Guard
  function showAlert(kind, tag, message, { showReturnLive = false } = {}) {
    isDrainOnStrip = false;
    els.alertStrip.className = `alert-strip visible alert-${kind}`;
    els.alertTag.textContent = tag;
    els.alertMsg.textContent = message;
    if (els.alertReturnLiveBtn) {
      els.alertReturnLiveBtn.hidden = !showReturnLive;
    }
  }

  function hideAlert() {
    isDrainOnStrip = false;
    els.alertStrip.className = 'alert-strip';
    if (els.alertReturnLiveBtn) {
      els.alertReturnLiveBtn.hidden = true;
    }
  }

  function setInputHint(hintEl, kindClass, message) {
    if (!hintEl) return;
    if (!message) {
      hintEl.hidden = true;
      hintEl.className = hintEl.id === 'quick-guard-hint' ? 'dark-field-hint' : 'field-hint';
      hintEl.textContent = '';
      return;
    }
    const base = hintEl.id === 'quick-guard-hint' ? 'dark-field-hint' : 'field-hint';
    hintEl.hidden = false;
    hintEl.className = `${base} ${kindClass}`.trim();
    hintEl.textContent = message;
  }

  function updateSeedBlockCounter() {
    const serverCount = appState?.counts?.serverBlockedSecrets || 0;
    const total = localBlockedCount + serverCount;
    if (els.seedBlocksStat) {
      els.seedBlocksStat.innerHTML = `Seed blocks logged: <span class="mono">${total}</span> (0 bytes sent)`;
    }
  }

  function enforceLocalSecretGuard(rawValue, targetInput = els.keyInput, targetHint = els.guardHint) {
    const check = guard.detectSecretMaterial(rawValue);
    if (!check.isSecret) return false;

    if (targetInput) {
      targetInput.value = '';
    }
    localBlockedCount += 1;
    updateSeedBlockCounter();

    if (targetInput === els.nodeInput && els.nodeHint) {
      els.nodeHint.className = 'field-hint hint-crimson';
      els.nodeHint.textContent = `BLOCKED LOCALLY: ${check.reason}`;
    } else if (targetHint) {
      setInputHint(targetHint, 'hint-crimson', `BLOCKED LOCALLY: ${check.reason}`);
    }
    showAlert('crimson', 'BLOCKED LOCALLY:', check.reason);
    showToast('Secret material wiped locally before network (0 bytes sent).');
    return true;
  }

  // Rewrites an element only when its markup changed, so a background refresh keeps focus and state
  function setHtmlIfChanged(el, html) {
    if (el.lastHtml === html) return false;
    el.lastHtml = html;
    el.innerHTML = html;
    return true;
  }

  // 4-Tile Unlock Timeline Rail & Live Countdown
  function updateTimelineTiles(remSec) {
    const warnHours = Number(appState?.runtime?.lockupWarnHours) || 24;
    const { isWatching } = currentGuardView();
    const hasWebhook = Boolean(watchStatus?.webhook?.configured);
    const withinWarn = warnHours === 24 ? 'Within 1 day' : `Within ${warnHours} hours`;
    const labels = isWatching
      ? {
          d7: 'Within 7 days',
          d3: 'Within 3 days',
          d1: `${withinWarn}: ${hasWebhook ? 'hourly webhook warning' : 'warning on this screen'}`,
          t0: `Last hour: ${hasWebhook ? 'webhook alert' : 'alert on this screen'}`,
        }
      : { d7: 'Within 7 days', d3: 'Within 3 days', d1: withinWarn, t0: 'Last hour' };

    const hasUnlock = Number.isFinite(remSec);
    let activeStage = hasUnlock && remSec <= 7 * 86400 ? 'd7' : null;
    let doneStages = new Set();

    if (hasUnlock && remSec <= 3600) {
      activeStage = 't0';
      doneStages = new Set(['d7', 'd3', 'd1']);
    } else if (hasUnlock && remSec <= warnHours * 3600) {
      activeStage = 'd1';
      doneStages = new Set(['d7', 'd3']);
    } else if (hasUnlock && remSec <= 3 * 86400) {
      activeStage = 'd3';
      doneStages = new Set(['d7']);
    }

    for (const tile of els.timelineTiles) {
      const stage = tile.dataset.stage;
      tile.classList.toggle('is-active', stage === activeStage);
      tile.classList.toggle('is-done', doneStages.has(stage));
      tile.querySelector('.tile-label').textContent = labels[stage];
    }
  }

  function startCountdownTick() {
    if (countdownTimer) clearInterval(countdownTimer);
    if (!activeUnlockEpoch) return;
    countdownTimer = setInterval(() => {
      if (!activeUnlockEpoch) return;
      const remaining = Math.max(0, activeUnlockEpoch - Math.floor(Date.now() / 1000));
      els.countdownClock.textContent = formatDuration(remaining);
      updateTimelineTiles(remaining);
    }, 1000);
  }

  // Telemetry Sparkline (Plotted from Real bench/soak-24h.json Hourly p50 Checkpoints)
  function renderHeroTelemetryBar(state) {
    const tel = sampleHelper?.VERIFIED_TELEMETRY || {
      soakChainVerifyMs: 0.46,
      soakHorizonP50Ms: 472,
      soakHorizonP95Ms: 624,
      soakPollsSuccess: 1385,
      soakPollsTotal: 1387,
      soakSuccessRatePct: 99.86,
      soakHttp429Count: 0,
      soakHourlyP50Ms: [689, 504, 488, 484, 480, 477, 475, 475, 474, 472, 471, 470, 471, 472],
    };

    const liveRtt = Number.isFinite(state?.snapshot?.latencyMs)
      ? Math.round(state.snapshot.latencyMs)
      : (Number.isFinite(state?.horizon?.lastLatencyMs) ? Math.round(state.horizon.lastLatencyMs) : null);

    const isDegraded = Boolean(state?.horizon?.degraded || state?.horizon?.status === 'DEGRADED(Horizon)');
    if (els.heroTelemetryDot) {
      els.heroTelemetryDot.classList.toggle('is-degraded', isDegraded);
    }

    const rttPart = liveRtt !== null && liveRefreshStatus === 'live'
      ? `${liveRtt}ms \u00b7 `
      : '';
    if (els.heroTelemetryText) {
      els.heroTelemetryText.textContent =
        `Pi Horizon \u00b7 ${rttPart}${tel.soakHorizonP50Ms}ms p50 \u00b7 ${tel.soakChainVerifyMs.toFixed(2)}ms verify \u00b7 ${tel.soakSuccessRatePct}% soak`;
    }

    if (els.labSoakSummary) {
      els.labSoakSummary.textContent =
        `${tel.soakPollsSuccess.toLocaleString('en-US')}/${tel.soakPollsTotal.toLocaleString('en-US')} polls (${tel.soakSuccessRatePct}%) \u00b7 ${tel.soakHorizonP50Ms}ms p50 \u00b7 ${tel.soakHorizonP95Ms}ms p95 \u00b7 ${tel.soakChainVerifyMs.toFixed(2)}ms verify \u00b7 ${tel.soakHttp429Count} HTTP 429s`;
    }

    if (els.heroSparklinePoly && Array.isArray(tel.soakHourlyP50Ms) && tel.soakHourlyP50Ms.length >= 2) {
      // Plot hours 1..24 steady-state p50 latency from bench/soak-24h.json
      const series = tel.soakHourlyP50Ms.slice(1);
      const minV = Math.min(...series) - 2;
      const maxV = Math.max(...series) + 2;
      const span = Math.max(1, maxV - minV);
      const pts = series.map((val, idx) => {
        const x = 2 + (idx / (series.length - 1)) * 116;
        const norm = (val - minV) / span;
        const y = 4 + norm * 16;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      els.heroSparklinePoly.setAttribute('points', pts);
    }
  }

  function currentGuardView() {
    const pw = appState?.sweeper?.peakWindow;
    return guardStatus.describeWatch(watchStatus, {
      elapsedMs: Date.now() - watchStatusAtMs,
      connectionLost,
      peakRatioPct: appState?.sweeper?.maxOutflowRatioPct,
      hasOutflow: Number(pw?.outflowTotalPi) > 0,
    });
  }

  // Wallet Watch Status card and Checklist: the same five live checks
  function buildReadinessItems(state) {
    const view = currentGuardView();
    const cbs = state?.snapshot?.claimableBalances || [];
    const totalPi = Number(state?.snapshot?.claimableTotal || 0);
    const threshold = state?.runtime?.sweeperThresholdPct || 85;
    const hasTestedAlert = (state?.counts?.replayReceipts || 0) > 0;
    const isPreview = Boolean(watchStatus?.isPreviewMode);
    const drain = watchStatus?.current?.drain;

    let watchSub = isPreview ? 'Off in this preview' : 'Not on for this wallet';
    if (drain) watchSub = `Drain found: ${guardStatus.describeDrain(drain)}`;
    else if (view.isWatching) watchSub = `Checked every ${watchStatus.pollIntervalSec}s, alert if ${threshold}% is sent out within an hour`;

    return [
      {
        id: 'horizon',
        title: 'Pi Mainnet connection',
        sub: view.isHealthy ? 'Last check worked' : 'No good recent check',
        desc: 'Balances and payments are read from the public Pi Mainnet API.',
        done: view.isHealthy,
        statusDone: 'Working',
        statusPending: 'Not working',
      },
      {
        id: 'guard',
        title: 'Secret keys are blocked',
        sub: 'Only a public address is accepted',
        desc: 'A pasted passphrase or S... key is wiped in the browser and never sent.',
        done: true,
        statusDone: 'On',
      },
      {
        id: 'schedule',
        title: 'Unlock dates loaded',
        sub: `${cbs.length} locked or claimable balance${cbs.length === 1 ? '' : 's'}, ${formatNumber(totalPi)} Pi`,
        desc: `${cbs.length} claimable balance record${cbs.length === 1 ? '' : 's'} read from Pi Mainnet.`,
        done: view.isHealthy && Boolean(state?.snapshot),
        statusDone: 'Loaded',
        statusPending: 'Not loaded',
      },
      {
        id: 'sweeper',
        title: 'Drain watch',
        sub: watchSub,
        desc: `Alerts when ${threshold}% or more is sent to unapproved addresses within 60 minutes.`,
        done: view.isWatching,
        statusDone: 'Watching',
        statusPending: drain ? 'Alert' : 'Not watching',
        isAlert: Boolean(drain),
      },
      {
        id: 'dryrun',
        title: 'Sample alert tried',
        sub: hasTestedAlert ? 'You have seen what an alert looks like' : 'See what an alert looks like',
        desc: 'Runs a made-up 90.93% drain so you know what to expect. Your wallet is not touched.',
        done: hasTestedAlert,
        statusDone: 'Tried',
        statusPending: 'Not tried',
        hasInlineAction: true,
      },
    ];
  }

  function renderReadinessAndChecklist(state) {
    const items = buildReadinessItems(state);
    const total = items.length;
    const doneCount = items.filter((item) => item.done).length;
    const offset = RING_CIRCUMFERENCE * (1 - doneCount / total);

    els.readinessRing.setAttribute('stroke-dasharray', RING_CIRCUMFERENCE.toFixed(2));
    els.readinessRing.setAttribute('stroke-dashoffset', offset.toFixed(2));
    els.readinessScoreText.textContent = `${doneCount}/${total}`;
    const badge = guardStatus.describeReadiness(watchStatus, currentGuardView(), state.mode === 'SIMULATED_REPLAY');
    els.readinessBadge.textContent = badge.text;
    els.readinessBadge.className = `ring-label is-${badge.tone}`;
    els.readinessRing.setAttribute('class', `ring-progress is-${badge.tone}`);

    els.checklistScoreBadge.textContent = `${doneCount}/${total} \u00b7 ${badge.text}`;
    const pillByTone = { safe: 'pill-emerald', alert: 'pill-crimson', bad: 'pill-amber', neutral: 'pill-neutral' };
    els.checklistScoreBadge.className = `status-pill ${pillByTone[badge.tone]} tabular-nums`;

    const iconFor = (item) => {
      if (item.isAlert) return SVG_WARN_TRIANGLE;
      return item.done ? SVG_CHECK_FILLED : SVG_NOT_DONE;
    };

    const changed = setHtmlIfChanged(els.readinessRows, items.map((item) => `
        <div class="readiness-row" id="readiness-row-${item.id}">
          <div class="readiness-row-left">
            ${iconFor(item)}
            <div class="readiness-text">
              <div class="readiness-title">${escapeHtml(item.title)}</div>
              <div class="readiness-sub">${escapeHtml(item.sub)}</div>
            </div>
          </div>
          ${item.hasInlineAction && !item.done ? '<button type="button" id="verify-dryrun-btn" class="btn-verify-inline">Try It</button>' : ''}
        </div>
      `).join(''));
    const tryAlertBtn = document.getElementById('verify-dryrun-btn');
    if (changed && tryAlertBtn) {
      tryAlertBtn.addEventListener('click', () => runFaultReplayAction(tryAlertBtn));
    }

    setHtmlIfChanged(els.interactiveChecklist, items.map((item) => {
      const pillClass = item.isAlert ? 'pill-crimson' : (item.done ? 'pill-emerald' : 'pill-neutral');
      return `
        <div class="check-item ${item.done ? 'is-checked' : ''}">
          <div class="check-item-label">
            ${iconFor(item)}
            <span>
              <span class="check-item-title">${escapeHtml(item.title)}</span>
              <span class="check-item-desc">${escapeHtml(item.desc)}</span>
            </span>
          </div>
          <span class="status-pill ${pillClass}">${escapeHtml(item.done ? item.statusDone : item.statusPending)}</span>
        </div>
      `;
    }).join(''));
  }

  // Lower Full-Width Table: Tracked Claimable Balances + Filter Pills
  function applyTrancheFilter(filter) {
    activeTrancheFilter = filter;
    for (const btn of els.filterButtons) {
      btn.classList.toggle('is-active', btn.dataset.filter === filter);
    }
    const rows = els.tranchesTbody.querySelectorAll('tr[data-category]');
    let visibleCount = 0;
    for (const row of rows) {
      const show = filter === 'all' || row.dataset.category === filter;
      row.classList.toggle('is-hidden-row', !show);
      if (show) visibleCount += 1;
    }
    const emptyRow = els.tranchesTbody.querySelector('tr.filter-empty-row');
    if (emptyRow) emptyRow.remove();
    if (visibleCount === 0 && rows.length > 0) {
      const tr = document.createElement('tr');
      tr.className = 'filter-empty-row';
      tr.innerHTML = `<td colspan="6" class="empty-state">No claimable balances in the "${escapeHtml(filter)}" bucket for this wallet.</td>`;
      els.tranchesTbody.appendChild(tr);
    }
  }

  for (const btn of els.filterButtons) {
    btn.addEventListener('click', () => applyTrancheFilter(btn.dataset.filter));
  }

  function classifyFullTablePill(cb, nowEpoch) {
    if (cb.state === 'CLAIMABLE_NOW') return { label: 'Claimable', pillClass: 'pill-emerald' };
    if (cb.state === 'LOCKED' && typeof cb.unlockAtEpoch === 'number') {
      const hrs = Math.max(0, cb.unlockAtEpoch - nowEpoch) / 3600;
      if (hrs <= 24) return { label: `T-${Math.max(1, Math.ceil(hrs))}h`, pillClass: 'pill-crimson' };
      if (hrs <= 72) return { label: 'Within 3 days', pillClass: 'pill-indigo' };
      if (hrs <= 168) return { label: 'Within 7 days', pillClass: 'pill-indigo' };
      return { label: 'Scheduled', pillClass: 'pill-neutral' };
    }
    return { label: cb.state || 'Unknown', pillClass: 'pill-neutral' };
  }

  function renderTrackedBalances(snap, explorerUrl, isSweeperAlert) {
    const { isWatching } = currentGuardView();
    const cbs = snap?.claimableBalances || [];
    const nowEpoch = Math.floor(Date.now() / 1000);
    const totalPi = Number(snap?.claimableTotal || 0);
    const sevenDaysSec = 7 * 86400;

    const claimableNow = cbs.filter((c) => c.state === 'CLAIMABLE_NOW');
    const locked = cbs
      .filter((c) => c.state === 'LOCKED' && typeof c.unlockAtEpoch === 'number')
      .map((c) => ({ ...c, rem: Math.max(0, c.unlockAtEpoch - nowEpoch) }))
      .sort((a, b) => a.rem - b.rem);
    const other = cbs.filter((c) => c.state !== 'CLAIMABLE_NOW' && !(c.state === 'LOCKED' && typeof c.unlockAtEpoch === 'number'));

    const priorityList = locked.filter((c) => c.rem <= sevenDaysSec);
    const upcomingList = locked.filter((c) => c.rem > sevenDaysSec);
    const next7dSum = priorityList.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
    const readyNowPi = claimableNow.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);

    // Header & Filter Counts
    if (els.tranchesTitle) {
      els.tranchesTitle.textContent = `Tracked Claimable Balances (${cbs.length} Balance${cbs.length === 1 ? '' : 's'} \u00b7 ${formatNumber(totalPi)} Pi Total)`;
    }
    if (els.filterAllBtn) els.filterAllBtn.textContent = `All ${cbs.length}`;
    if (els.filterPriorityBtn) els.filterPriorityBtn.textContent = `Priority ${priorityList.length}`;
    if (els.filterUpcomingBtn) els.filterUpcomingBtn.textContent = `Upcoming ${upcomingList.length}`;
    if (els.filterClaimableBtn) els.filterClaimableBtn.textContent = `Claimable ${claimableNow.length}`;
    if (els.next7dAmount) els.next7dAmount.textContent = `${formatNumber(next7dSum)} Pi`;

    const ordered = [...locked, ...claimableNow, ...other];

    if (ordered.length === 0) {
      setHtmlIfChanged(els.tranchesTbody, '<tr><td colspan="6" class="empty-state">No claimable balances found on this wallet.</td></tr>');
    } else {
      const rowsChanged = setHtmlIfChanged(els.tranchesTbody, ordered.map((cb, idx) => {
        const trancheNum = String(idx + 1).padStart(2, '0');
        const shortId = shortTrancheId(cb.id);
        const isLocked = cb.state === 'LOCKED' && typeof cb.rem === 'number';
        const isPriority = isLocked && cb.rem <= sevenDaysSec;
        const category = cb.state === 'CLAIMABLE_NOW'
          ? 'claimable'
          : (isPriority ? 'priority' : 'upcoming');
        const isFirstPriority = idx === 0 && isLocked;

        const utcLabel = cb.unlockAtIso
          ? formatUtcCompact(cb.unlockAtIso)
          : (cb.state === 'CLAIMABLE_NOW' ? 'Unconditional' : 'Unknown');
        const remLabel = cb.state === 'CLAIMABLE_NOW'
          ? '(Ready)'
          : (typeof cb.rem === 'number' ? `(${formatHumanWait(cb.rem)})` : '');

        let guardBadgeHtml = '<span class="guard-badge guard-badge-neutral">Later</span>';
        if (category === 'priority') {
          guardBadgeHtml = isWatching
            ? '<span class="guard-badge guard-badge-indigo">Watching</span>'
            : '<span class="guard-badge guard-badge-neutral">Not Watched</span>';
        } else if (category === 'claimable') {
          guardBadgeHtml = '<span class="guard-badge guard-badge-emerald">Claimable Now</span>';
        }

        let riskHtml = '<span class="risk-cell is-muted">Scheduled</span>';
        if (isFirstPriority && isSweeperAlert) {
          riskHtml = '<span class="risk-cell is-crimson"><span class="risk-dot-crimson" aria-hidden="true"></span>Drain alert</span>';
        } else if (isLocked && cb.rem <= 86400) {
          riskHtml = `<span class="risk-cell is-crimson"><span class="risk-dot-crimson" aria-hidden="true"></span>Within ${Math.max(1, Math.ceil(cb.rem / 3600))}h</span>`;
        } else if (isLocked && cb.rem <= 3 * 86400) {
          riskHtml = '<span class="risk-cell is-indigo">Within 3 days</span>';
        } else if (isPriority) {
          riskHtml = '<span class="risk-cell is-emerald">Within 7 days</span>';
        } else if (category === 'claimable') {
          riskHtml = '<span class="risk-cell is-emerald">Unlocked</span>';
        }

        let actionHtml = '';
        if (isFirstPriority) {
          actionHtml = `<button type="button" class="table-action-btn is-indigo" data-tranche-action="replay" data-tranche-num="${trancheNum}">Sample Alert</button>`;
        } else if (category === 'claimable') {
          actionHtml = `<a class="table-action-btn" href="${escapeHtml(explorerUrl)}" target="_blank" rel="noopener noreferrer">Explorer</a>`;
        } else {
          actionHtml = `<button type="button" class="table-action-btn" data-tranche-action="inspect" data-tranche-num="${trancheNum}" data-tranche-pred="${escapeHtml(cb.predicateKind || 'predicate')}">Inspect</button>`;
        }

        return `
          <tr class="${isFirstPriority ? 'is-priority-top' : ''}" data-category="${category}">
            <td class="tranche-id-cell mono" data-label="Balance ID">#${trancheNum} &middot; ${escapeHtml(shortId)}</td>
            <td data-label="Unlock Window (UTC)"><span class="unlock-cell-val">${escapeHtml(utcLabel)}<span class="unlock-rem-muted">${escapeHtml(remLabel)}</span></span></td>
            <td class="text-right tranche-amount-cell mono" data-label="Amount (Pi)">${formatNumber(cb.amount)} ${escapeHtml(cb.asset || 'Pi')}</td>
            <td data-label="Guard Status">${guardBadgeHtml}</td>
            <td data-label="Risk / Tier">${riskHtml}</td>
            <td class="text-right" data-label="Action">${actionHtml}</td>
          </tr>
        `;
      }).join(''));

      // Wire row action buttons
      for (const btn of rowsChanged ? els.tranchesTbody.querySelectorAll('button[data-tranche-action]') : []) {
        btn.addEventListener('click', () => {
          const action = btn.dataset.trancheAction;
          const num = btn.dataset.trancheNum;
          if (action === 'replay') {
            runFaultReplayAction(btn, { switchToLab: false });
          } else {
            setActiveNav('checklist');
            showToast(`Balance #${num} (${btn.dataset.tranchePred}) is in the list on this tab.`);
          }
        });
      }
    }

    applyTrancheFilter(activeTrancheFilter);

    // Tab 2 Summary Metrics & Full Predicate Table
    if (els.summaryAvailablePi) els.summaryAvailablePi.textContent = `${formatNumber(snap?.availableBalance || 0)} Pi`;
    if (els.summaryClaimablePi) els.summaryClaimablePi.textContent = `${formatNumber(totalPi)} Pi`;
    if (els.summaryReadyCount) {
      els.summaryReadyCount.textContent = claimableNow.length > 0
        ? `${claimableNow.length} (${formatNumber(readyNowPi)} Pi)`
        : '0 balances';
    }
    if (els.scheduleExplorerLink && explorerUrl) {
      els.scheduleExplorerLink.href = explorerUrl;
    }

    if (els.fullClaimsSubtitle) {
      els.fullClaimsSubtitle.textContent = `${cbs.length} parsed claimable balance${cbs.length === 1 ? '' : 's'} (${locked.length} locked, ${claimableNow.length} claimable now)`;
    }
    if (els.fullClaimsTotal) {
      els.fullClaimsTotal.textContent = `Total: ${formatNumber(totalPi)} Pi`;
    }

    if (ordered.length === 0) {
      els.fullClaimsTbody.innerHTML = '<tr><td colspan="5" class="empty-state">No claimable balances tracked for this public key.</td></tr>';
    } else {
      els.fullClaimsTbody.innerHTML = ordered.map((cb, idx) => {
        const status = classifyFullTablePill(cb, nowEpoch);
        const utcFull = cb.unlockAtIso ? formatShortUtc(cb.unlockAtIso) : 'Unconditional';
        const remText = cb.state === 'CLAIMABLE_NOW'
          ? 'Ready now'
          : (typeof cb.rem === 'number' ? `in ${formatHumanWait(cb.rem)}` : 'Unknown');
        return `
          <tr>
            <td>
              <div class="tranche-amount tabular-nums">${formatNumber(cb.amount)} ${escapeHtml(cb.asset || 'Pi')}</div>
              <div class="tranche-sub mono">#${String(idx + 1).padStart(2, '0')} &middot; ${escapeHtml(shortTrancheId(cb.id))}</div>
            </td>
            <td class="mono">${escapeHtml(cb.predicateKind || 'unknown')}</td>
            <td class="tabular-nums">${escapeHtml(utcFull)}</td>
            <td class="tabular-nums">${escapeHtml(remText)}</td>
            <td class="text-right">
              <span class="status-pill ${status.pillClass}">${escapeHtml(status.label)}</span>
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  // 60-Minute Sweeper Outflow SVG Chart (Tab 3)
  function renderSweeperChart(sweeper, snap, rt) {
    const thresholdPct = Number(rt?.sweeperThresholdPct) || 85;
    const windowMinutes = Number(rt?.sweeperWindowMinutes) || 60;
    const winMs = windowMinutes * 60 * 1000;

    const X0 = 38;
    const X1 = 348;
    const W = X1 - X0;
    const Y0 = 18;
    const Y1 = 126;
    const H = Y1 - Y0;

    const mapX = (frac) => X0 + Math.max(0, Math.min(1, frac)) * W;
    const mapY = (pct) => Y1 - (Math.max(0, Math.min(100, pct)) / 100) * H;
    const threshY = mapY(thresholdPct);

    const tickFracs = [0, 0.25, 0.5, 0.75, 1];
    const xTicksSvg = tickFracs.map((f, i) => {
      const minVal = Math.round(f * windowMinutes);
      const label = i === tickFracs.length - 1 ? `${minVal} min` : String(minVal);
      const anchor = i === 0 ? 'start' : (i === tickFracs.length - 1 ? 'end' : 'middle');
      return `<text x="${mapX(f).toFixed(1)}" y="140" text-anchor="${anchor}" font-size="11" fill="var(--ink-muted)" class="lg-svg-mono">${label}</text>`;
    }).join('');

    const payments = Array.isArray(snap?.payments) ? snap.payments : [];
    const outgoing = payments.filter((p) => p.direction === 'OUT' && Number(p.amount) > 0);
    const pw = sweeper?.peakWindow || null;
    const isAlertAbove = Boolean(pw && (sweeper.status === 'ALERT' || Number(pw.ratioPct) >= thresholdPct));
    const alertLabelY = isAlertAbove ? Math.max(12, Y0 - 4) : Math.max(12, threshY - 5);

    const frameSvg = `
      <rect x="${X0}" y="${Y0}" width="${W}" height="${(threshY - Y0).toFixed(1)}" fill="var(--crimson-bg)"></rect>
      <line x1="${X0}" y1="${mapY(100)}" x2="${X1}" y2="${mapY(100)}" stroke="var(--border-solid)" stroke-width="1" opacity="0.5"></line>
      <line x1="${X0}" y1="${mapY(50)}" x2="${X1}" y2="${mapY(50)}" stroke="var(--border-solid)" stroke-width="1" opacity="0.5"></line>
      <line x1="${X0}" y1="${mapY(0)}" x2="${X1}" y2="${mapY(0)}" stroke="var(--border-solid)" stroke-width="1"></line>
      <line x1="${X0}" y1="${threshY.toFixed(1)}" x2="${X1}" y2="${threshY.toFixed(1)}" stroke="var(--crimson)" stroke-width="1.3" stroke-dasharray="4 3"></line>
      <text x="${X1}" y="${alertLabelY.toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="var(--crimson)">Alert at ${thresholdPct}%</text>
      <text x="32" y="${(mapY(100) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--ink-muted)" class="lg-svg-mono">100%</text>
      <text x="32" y="${(mapY(50) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--ink-muted)" class="lg-svg-mono">50%</text>
      <text x="32" y="${(mapY(0) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--ink-muted)" class="lg-svg-mono">0%</text>
      ${xTicksSvg}
    `;

    if (!pw) {
      const calmMsg = outgoing.length === 0
        ? '0 rapid outflows in recent payment history (safe below 85%)'
        : 'All recent outflows went to allowlisted recipients';
      els.sweeperChartSvg.innerHTML = `
        ${frameSvg}
        <line x1="${X0}" y1="${(mapY(0) - 1).toFixed(1)}" x2="${X1}" y2="${(mapY(0) - 1).toFixed(1)}" stroke="var(--emerald)" stroke-width="2.2"></line>
        <text x="${((X0 + X1) / 2).toFixed(1)}" y="78" text-anchor="middle" font-size="12" fill="var(--ink-secondary)">${escapeHtml(calmMsg)}</text>
      `;
      els.sweeperChartFig.setAttribute('aria-label', `${calmMsg}. Alert threshold is ${thresholdPct}% over ${windowMinutes} minutes.`);
      els.sweeperChartCap.textContent = `${calmMsg}. Alert threshold is ${thresholdPct}% over ${windowMinutes} minutes.`;
      return;
    }

    const winStartMs = Date.parse(pw.windowStart);
    const winEndMs = Date.parse(pw.windowEnd);
    const startMs = Number.isFinite(winStartMs) ? winStartMs : (Number.isFinite(winEndMs) ? winEndMs - winMs : Date.now() - winMs);
    const idSet = new Set((pw.paymentIds || []).filter(Boolean));

    const matched = outgoing
      .filter((p) => idSet.has(p.id) || idSet.has(p.transactionHash))
      .map((p) => ({
        amount: Number(p.amount) || 0,
        tsMs: Date.parse(p.createdAt || pw.windowEnd || ''),
      }))
      .filter((p) => Number.isFinite(p.tsMs))
      .sort((a, b) => a.tsMs - b.tsMs);

    const preBal = Number(pw.preBalancePi) > 0
      ? Number(pw.preBalancePi)
      : (Number(pw.ratioPct) > 0 ? (Number(pw.outflowTotalPi) * 100) / Number(pw.ratioPct) : 0);

    const visualMinPct = Number(pw.outflowTotalPi) > 0 && Number(pw.ratioPct) < 1 ? 1.5 : 0;

    const events = [];
    if (matched.length > 0 && preBal > 0) {
      let running = 0;
      for (const m of matched) {
        running += m.amount;
        const frac = Math.max(0, Math.min(1, (m.tsMs - startMs) / winMs));
        const rawPct = Math.min(100, (running / preBal) * 100);
        events.push({ frac, pct: Math.max(rawPct, visualMinPct * (running / Math.max(0.0001, Number(pw.outflowTotalPi)))), tsMs: m.tsMs });
      }
      events[events.length - 1].pct = Math.max(visualMinPct, Math.min(100, Number(pw.ratioPct)));
    } else {
      const endFrac = Number.isFinite(winEndMs) ? Math.max(0, Math.min(1, (winEndMs - startMs) / winMs)) : 0;
      events.push({ frac: endFrac, pct: Math.max(visualMinPct, Math.min(100, Number(pw.ratioPct))), tsMs: winEndMs || startMs });
    }

    const pts = [];
    let curPct = 0;
    pts.push({ x: mapX(0), y: mapY(0), pct: 0, frac: 0 });
    for (const ev of events) {
      const px = mapX(ev.frac);
      const py = mapY(ev.pct);
      pts.push({ x: px, y: mapY(curPct), pct: curPct, frac: ev.frac });
      pts.push({ x: px, y: py, pct: ev.pct, frac: ev.frac });
      curPct = ev.pct;
    }
    pts.push({ x: mapX(1), y: mapY(curPct), pct: curPct, frac: 1 });

    const areaD = [
      `M ${pts[0].x.toFixed(1)} ${mapY(0).toFixed(1)}`,
      ...pts.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`),
      `L ${X1} ${mapY(0).toFixed(1)} Z`,
    ].join(' ');

    const safeSegs = [];
    const alertSegs = [];
    let crossPoint = null;

    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      if (a.pct < thresholdPct && b.pct >= thresholdPct) {
        safeSegs.push(`M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${threshY.toFixed(1)}`);
        alertSegs.push(`M ${b.x.toFixed(1)} ${threshY.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
        if (!crossPoint) crossPoint = { x: b.x, y: b.y };
      } else if (a.pct >= thresholdPct || b.pct >= thresholdPct) {
        alertSegs.push(`M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
      } else {
        safeSegs.push(`M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
      }
    }

    const isAlert = sweeper.status === 'ALERT' || Number(pw.ratioPct) >= thresholdPct;
    const peakEvent = events[events.length - 1];
    const peakX = mapX(peakEvent.frac);
    const peakY = mapY(peakEvent.pct);
    const dotX = crossPoint ? crossPoint.x : peakX;
    const dotY = crossPoint ? crossPoint.y : peakY;

    const txCount = Number(pw.txCount) || (pw.paymentIds ? pw.paymentIds.length : matched.length) || 1;
    const recipCount = Array.isArray(pw.recipients) ? pw.recipients.length : 1;
    const peakUtc = formatUtcHm(pw.windowEnd || peakEvent.tsMs);
    const startUtc = formatUtcHm(startMs);
    const ratioDisplay = Number(pw.ratioPct) === 0 && Number(pw.outflowTotalPi) > 0
      ? `${formatSmallPi(pw.outflowTotalPi)} Pi (<0.01%)`
      : `${Number(pw.ratioPct).toFixed(2)}%`;
    const focalText = `${ratioDisplay} \u00b7 ${txCount} tx \u00b7 ${isAlert ? peakUtc : 'safe'}`;

    const labelAnchor = dotX < 180 ? 'start' : 'end';
    const labelX = dotX < 180 ? Math.max(X0 + 8, dotX + 8) : Math.min(X1 - 6, dotX - 8);
    const labelY = isAlert ? Math.min(Y1 - 14, threshY + 18) : Math.max(Y0 + 18, peakY - 12);

    const dotSvg = isAlert
      ? `<circle cx="${dotX.toFixed(1)}" cy="${dotY.toFixed(1)}" r="4.2" fill="var(--crimson)"></circle>`
      : `<circle cx="${peakX.toFixed(1)}" cy="${peakY.toFixed(1)}" r="3.8" fill="var(--emerald)"></circle>`;

    els.sweeperChartSvg.innerHTML = `
      ${frameSvg}
      <path d="${areaD}" fill="${isAlert ? 'var(--crimson-soft)' : 'var(--emerald-soft)'}" opacity="0.55"></path>
      ${safeSegs.length ? `<path d="${safeSegs.join(' ')}" fill="none" stroke="var(--emerald)" stroke-width="2.2" stroke-linejoin="miter"></path>` : ''}
      ${alertSegs.length ? `<path d="${alertSegs.join(' ')}" fill="none" stroke="var(--crimson)" stroke-width="2.2" stroke-linejoin="miter"></path>` : ''}
      ${dotSvg}
      <text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${labelAnchor}" font-size="12" font-weight="600" fill="${isAlert ? 'var(--crimson)' : 'var(--emerald)'}">${escapeHtml(focalText)}</text>
      ${startUtc ? `<text x="${X0}" y="153" text-anchor="start" font-size="10" fill="var(--ink-muted)" class="lg-svg-mono">Window start ${escapeHtml(startUtc)}</text>` : ''}
    `;

    const summaryText = `Peak ${windowMinutes}-minute outflow was ${ratioDisplay} of the pre-window balance, ${isAlert ? 'above' : 'below'} the ${thresholdPct}% alert line. ${txCount} ${txCount === 1 ? 'payment' : 'payments'} to ${recipCount} ${recipCount === 1 ? 'address' : 'addresses'} outside the allow list.`;
    els.sweeperChartFig.setAttribute('aria-label', summaryText);
    els.sweeperChartCap.textContent = summaryText;
  }

  // Alert Preview & Zero-Network WebCrypto Verifier (Tab 3)
  function pickPreviewReceipt(state) {
    const receipts = state?.receipts || [];
    if (receipts.length === 0) return null;
    const ver = state?.verification;
    if (ver && !ver.ok && ver.failedSeq) {
      const tampered = receipts.find((r) => r.seq === ver.failedSeq);
      if (tampered) return tampered;
    }
    return (
      receipts.find((r) => r.severity === 'ALERT') ||
      receipts.find((r) => r.severity === 'WARN') ||
      receipts[0]
    );
  }

  function buildWebhookPlainText(r) {
    const badge = r.sourceMode === 'SIMULATED_REPLAY' ? '[SIMULATED REPLAY]' : '[LIVE MAINNET]';
    const sha16 = String(r.currHash || '').slice(0, 16);
    return {
      badge,
      sha16,
      text: `${badge} [${r.severity}] ${r.eventType}: ${r.summary} (seq #${r.seq}, sha256=${sha16}...)`,
    };
  }

  function renderLinkedMessageHtml(r) {
    const { badge, sha16 } = buildWebhookPlainText(r);
    return `<strong>${escapeHtml(badge)} [${escapeHtml(r.severity)}]</strong> ${escapeHtml(r.eventType)}: ${escapeHtml(r.summary)} (seq #${escapeHtml(String(r.seq))}, sha256=<span class="mono lg-hash-link">${escapeHtml(sha16)}</span>...)`;
  }

  function renderPreviewMessagePanel(r) {
    const tsLabel = formatShortUtc(r.createdAt) || `${String(r.createdAt || '').slice(0, 19).replace('T', ' ')} UTC`;
    const linkedHtml = renderLinkedMessageHtml(r);

    if (activePreviewTab === 'json') {
      const { text } = buildWebhookPlainText(r);
      const payload = {
        content: text,
        text,
        lockguard: {
          seq: r.seq,
          sourceMode: r.sourceMode,
          eventType: r.eventType,
          severity: r.severity,
          publicKey: r.publicKey,
          summary: r.summary,
          currHash: r.currHash,
          prevHash: r.prevHash,
          createdAt: r.createdAt,
        },
      };
      els.apMessage.innerHTML = `<pre class="lg-ap-json mono"><code>${escapeHtml(JSON.stringify(payload, null, 2))}</code></pre>`;
      return;
    }

    els.apMessage.innerHTML = `
      <div class="lg-ap-discord">
        <div class="lg-ap-avatar" aria-hidden="true">LG</div>
        <div class="lg-ap-discord-body">
          <div class="lg-ap-discord-meta">
            <span class="lg-ap-sender">LockGuard Desk</span>
            <span class="lg-ap-ts mono">${escapeHtml(tsLabel)}</span>
          </div>
          <p class="lg-ap-msg-text">${linkedHtml}</p>
        </div>
      </div>
    `;
  }

  function renderHashDiffSpans(sealed, recomputed) {
    const s = String(sealed || '');
    const c = String(recomputed || '');
    let idx = 0;
    const maxLen = Math.max(s.length, c.length);
    while (idx < maxLen && s[idx] === c[idx]) idx += 1;
    const formatOne = (str) =>
      `${escapeHtml(str.slice(0, idx))}<span class="lg-hash-diff">${escapeHtml(str.slice(idx))}</span>`;
    return {
      sealedHtml: formatOne(s),
      recomputedHtml: formatOne(c),
    };
  }

  function formatPrettyPayload(payloadJson) {
    if (!payloadJson) return '';
    try {
      return JSON.stringify(JSON.parse(payloadJson), null, 2);
    } catch {
      return String(payloadJson);
    }
  }

  function renderAlertPreview(state) {
    const rt = state?.runtime || {};
    if (rt.webhookConfigured) els.apNotice.textContent = 'This message goes to your webhook.';
    else if (rt.isPreviewMode) els.apNotice.textContent = 'Message format only. This preview does not send alerts.';
    else els.apNotice.textContent = 'Message format only. No webhook is set, so nothing is sent.';

    const r = pickPreviewReceipt(state);
    activePreviewReceipt = r;

    if (!r) {
      const syncMsg = liveRefreshStatus === 'syncing'
        ? 'Syncing latest Pi Mainnet receipt for browser verification...'
        : 'Click Run Fault Replay above to make a sample 90.93% drain alert and check its SHA-256 receipt.';
      els.apMessage.innerHTML = `<div class="lg-ap-empty-box">${escapeHtml(syncMsg)}</div>`;
      setHtmlIfChanged(els.apReceipt, '');
      els.apReceipt.hidden = true;
      return;
    }

    els.apReceipt.hidden = false;
    renderPreviewMessagePanel(r);

    const curr = String(r.currHash || '');
    const currHead = curr.slice(0, 16);
    const currTail = curr.slice(16);
    const prettyPayload = formatPrettyPayload(r.payloadJson);
    const secureOk = Boolean(window.isSecureContext && window.crypto && window.crypto.subtle);

    const receiptChanged = setHtmlIfChanged(els.apReceipt, `
      <div class="lg-ap-receipt-head">
        <span class="lg-ap-receipt-title">Receipt #${String(r.seq).padStart(3, '0')}</span>
        <span class="lg-ap-prev mono">prev: ${escapeHtml(shortHash(r.prevHash))}</span>
      </div>
      <div class="lg-ap-curr-row">
        <code><span class="lg-hash-link">${escapeHtml(currHead)}</span>${escapeHtml(currTail)}</code>
        <button id="ap-copy-hash-btn" type="button" class="btn btn-secondary btn-sm">Copy</button>
      </div>
      <p class="lg-ap-formula">currHash = SHA-256(prevHash + canonical payload)</p>
      <details class="lg-ap-payload">
        <summary>Show canonical payload</summary>
        <pre class="mono">${escapeHtml(prettyPayload)}</pre>
      </details>
      <div class="lg-ap-verify-row">
        <div class="lg-ap-verify-actions">
          <button id="ap-verify-btn" type="button" class="btn btn-primary btn-sm" ${secureOk ? '' : 'disabled'}>Verify in browser</button>
          <button id="ap-tamper-btn" type="button" class="btn btn-danger-outline btn-sm">Test 1-Byte Tamper</button>
        </div>
        ${secureOk ? '' : '<p class="lg-ap-note">Browser hash check needs HTTPS or localhost.</p>'}
        <div id="ap-verify-result" aria-live="polite"></div>
      </div>
    `);
    if (!receiptChanged) return;

    const copyBtn = document.getElementById('ap-copy-hash-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(curr);
          }
          copyBtn.textContent = 'Copied';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
        } catch {
          copyBtn.textContent = 'Copy';
        }
      });
    }

    const apTamperBtn = document.getElementById('ap-tamper-btn');
    if (apTamperBtn) {
      apTamperBtn.addEventListener('click', () => triggerTamperTest());
    }

    const verifyBtn = document.getElementById('ap-verify-btn');
    const resultEl = document.getElementById('ap-verify-result');
    if (verifyBtn && secureOk) {
      verifyBtn.addEventListener('click', async () => {
        verifyBtn.disabled = true;
        verifyBtn.setAttribute('aria-busy', 'true');
        verifyBtn.textContent = 'Verifying...';
        try {
          const recomputed = await lgSha256Hex(String(r.prevHash || '') + String(r.payloadJson || ''));
          const ok = recomputed === curr;
          if (ok) {
            const shortRecomp = `${recomputed.slice(0, 4)}...${recomputed.slice(-4)}`;
            resultEl.innerHTML = `
              <div class="lg-ap-result lg-ap-result-ok">
                <div class="lg-ap-result-line">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  <span>Match. Recomputed in your browser: <span class="mono">${escapeHtml(shortRecomp)}</span></span>
                </div>
              </div>
              <p class="lg-ap-note">Nothing was sent to the server for this check (0 network calls).</p>
            `;
          } else {
            const { sealedHtml, recomputedHtml } = renderHashDiffSpans(curr, recomputed);
            resultEl.innerHTML = `
              <div class="lg-ap-result lg-ap-result-bad">
                <div class="lg-ap-result-line">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="15" y1="9" x2="9" y2="15"></line>
                    <line x1="9" y1="9" x2="15" y2="15"></line>
                  </svg>
                  <span>Mismatch. This receipt was changed after it was sealed.</span>
                </div>
                <div class="lg-ap-diff-block">
                  <div><span class="lg-ap-hash-tag">Sealed:</span>${sealedHtml}</div>
                  <div><span class="lg-ap-hash-tag">Browser:</span>${recomputedHtml}</div>
                </div>
              </div>
              <p class="lg-ap-note">Nothing was sent to the server for this check (0 network calls).</p>
            `;
          }
        } catch (err) {
          resultEl.innerHTML = `<p class="lg-ap-note">Could not verify locally: ${escapeHtml(err.message)}</p>`;
        } finally {
          verifyBtn.disabled = false;
          verifyBtn.removeAttribute('aria-busy');
          verifyBtn.textContent = 'Verify in browser';
        }
      });
    }
  }

  function setActivePreviewTab(target) {
    activePreviewTab = target;
    for (const btn of els.apTabs) {
      const selected = btn.dataset.target === target;
      btn.setAttribute('aria-selected', String(selected));
      btn.setAttribute('tabindex', selected ? '0' : '-1');
      if (selected) {
        els.apMessage.setAttribute('aria-labelledby', btn.id);
      }
    }
    if (activePreviewReceipt) {
      renderPreviewMessagePanel(activePreviewReceipt);
    }
  }

  function renderHorizonHealth(horizon) {
    if (!horizon || !els.horizonText) return;
    if (horizon.status === 'DEGRADED(Horizon)' || horizon.degraded) {
      const checked = horizon.lastCheckedAt ? ` @ ${horizon.lastCheckedAt.slice(11, 19)}Z` : '';
      els.horizonText.textContent = `DEGRADED(Horizon)${checked}`;
      return;
    }
    if (horizon.status === 'OK') {
      const lat = horizon.lastLatencyMs !== null && horizon.lastLatencyMs !== undefined ? ` (${horizon.lastLatencyMs}ms)` : '';
      els.horizonText.textContent = `OK${lat}`;
    } else {
      els.horizonText.textContent = 'Ready';
    }
  }

  function renderNodeProbeSection(probe, rt) {
    if (!els.nodeBadge || !els.nodeValue) return;
    const p = probe || { status: rt.isPreviewMode ? 'READY_SSRF_GUARDED' : 'UNCONFIGURED', host: '' };
    const hasHost = Boolean(p.host && String(p.host).trim());

    if (p.status === 'DISABLED') {
      els.nodeBadge.className = 'status-pill pill-neutral';
      els.nodeBadge.textContent = 'Disabled';
      els.nodeValue.className = 'node-result-val';
      els.nodeValue.textContent = 'Disabled';
    } else if (!hasHost && !['REACHABLE', 'UNREACHABLE', 'BLOCKED'].includes(p.status)) {
      els.nodeBadge.className = 'status-pill pill-neutral';
      els.nodeBadge.textContent = 'Optional';
      els.nodeValue.className = 'node-result-val';
      els.nodeValue.textContent = 'Ready to probe';
    } else if (p.status === 'REACHABLE') {
      els.nodeBadge.className = 'status-pill pill-emerald';
      els.nodeBadge.textContent = 'Reachable';
      els.nodeValue.className = 'node-result-val mono';
      els.nodeValue.textContent = `${p.latencyMs} ms`;
    } else if (p.status === 'UNREACHABLE') {
      els.nodeBadge.className = 'status-pill pill-crimson';
      els.nodeBadge.textContent = 'Down';
      els.nodeValue.className = 'node-result-val is-alert';
      els.nodeValue.textContent = 'Unreachable';
    } else if (p.status === 'BLOCKED') {
      els.nodeBadge.className = 'status-pill pill-crimson';
      els.nodeBadge.textContent = 'SSRF Blocked';
      els.nodeValue.className = 'node-result-val is-alert';
      els.nodeValue.textContent = 'Blocked by SSRF Guard';
    } else {
      els.nodeBadge.className = 'status-pill pill-neutral';
      els.nodeBadge.textContent = 'Ready';
      els.nodeValue.className = 'node-result-val';
      els.nodeValue.textContent = 'Ready to probe';
    }

    if (hasHost) {
      const checkedLabel = p.checkedAt ? ` | Checked ${p.checkedAt.slice(11, 19)} UTC` : '';
      els.nodeMeta.innerHTML = `TCP <span class="mono">${escapeHtml(p.host)}:${escapeHtml(String(p.port || 31400))}</span>${escapeHtml(checkedLabel)}`;
    } else {
      els.nodeMeta.textContent = 'Enter a public host above or set NODE_HOST in SoloHost.';
    }
    els.nodeDetail.textContent = p.message || 'Optional TCP :31400 reachability monitor.';
    if (els.nodeHint) {
      els.nodeHint.textContent = rt.isPreviewMode
        ? 'Preview SSRF guard blocks RFC1918, loopback, link-local, and non-global IPv6 ranges.'
        : 'SoloHost local TCP :31400 probe (optional disable for non-hairpin NAT).';
    }
  }

  function applyWatchStatus(watch) {
    watchStatus = watch;
    watchStatusAtMs = Date.now();
    connectionLost = false;
  }

  function renderDrainStrip() {
    const drains = guardStatus.listDrains(watchStatus);
    const ids = drains.map((d) => d.id).join('|');
    document.title = drains.length > 0 ? `ALERT - ${PAGE_TITLE}` : PAGE_TITLE;
    if (!ids) {
      if (isDrainOnStrip) hideAlert();
      shownDrainIds = '';
      return;
    }
    const stripIsFree = !els.alertStrip.classList.contains('visible');
    if (ids === dismissedDrainIds || (ids === shownDrainIds && !stripIsFree)) return;
    showAlert('crimson', watchStatus.isPreviewMode ? 'Drain found:' : 'ALERT:', drains.map((d) => d.text).join(' '));
    isDrainOnStrip = true;
    shownDrainIds = ids;
  }

  function renderWatchedWallets() {
    const wallets = watchStatus?.wallets || [];
    els.watchedWallets.hidden = wallets.length === 0;
    const changed = setHtmlIfChanged(els.watchedWallets, `<span class="watched-label">Watching:</span>${wallets.map((w) => `
      <span class="watched-chip${w.publicKey === watchStatus.current?.publicKey ? ' is-current' : ''}">
        <button type="button" class="mono" data-show-wallet="${escapeHtml(w.publicKey)}">${escapeHtml(shortKey(w.publicKey))}</button>
        ${w.source === 'screen' ? `<button type="button" class="chip-stop" data-stop-wallet="${escapeHtml(w.publicKey)}" aria-label="Stop watching ${escapeHtml(shortKey(w.publicKey))}">Stop</button>` : ''}
      </span>`).join('')}`);
    if (!changed) return;
    for (const btn of els.watchedWallets.querySelectorAll('[data-show-wallet]')) {
      btn.addEventListener('click', () => submitWatch(btn.dataset.showWallet, null, els.quickKeyInput, els.quickGuardHint));
    }
    for (const btn of els.watchedWallets.querySelectorAll('[data-stop-wallet]')) {
      btn.addEventListener('click', () => stopWatching(btn.dataset.stopWallet));
    }
  }

  // Everything that says whether LockGuard Desk is watching. Also runs on a timer, because
  // "fine" turns into "old" when no new answer arrives.
  function renderGuardStatus() {
    if (!appState) return;
    const isReplay = appState.mode === 'SIMULATED_REPLAY';
    const view = currentGuardView();
    const tone = isReplay ? 'alert' : view.tone;

    els.heroGuardPill.className = `obsidian-guard-pill is-${tone}`;
    els.heroGuardText.textContent = isReplay
      ? `SAMPLE ALERT \u00b7 ${Number(appState.sweeper?.maxOutflowRatioPct || 0).toFixed(2)}% SENT OUT IN 60 MIN`
      : view.pill;
    els.topbarStatusDot.className = `status-dot is-${tone}${tone === 'safe' ? ' status-dot-pulse' : ''}`;
    els.topbarStatusText.textContent = isReplay ? 'Sample alert, not real' : view.topbar;
    els.channelNotice.className = `channel-notice is-${view.noticeTone}`;
    els.channelNotice.textContent = view.notice;

    renderWatchedWallets();
    renderDrainStrip();
    renderReadinessAndChecklist(appState);
    updateTimelineTiles(activeUnlockEpoch ? Math.max(0, activeUnlockEpoch - Math.floor(Date.now() / 1000)) : null);
  }

  // Master State Renderer
  function renderState(incomingState) {
    let state = incomingState;
    if (state.watch) applyWatchStatus(state.watch);
    const pendingKey = !state.snapshot && state.watch?.current?.publicKey;
    if (pendingKey) {
      // The watched wallet has no data yet: say so instead of showing the sample wallet
      state = {
        ...state,
        snapshot: { publicKey: pendingKey, isMissing: true, availableBalance: 0, claimableTotal: 0, claimableBalances: [], payments: [], nextUnlock: null },
      };
    } else if (!state?.snapshot && state?.mode !== 'SIMULATED_REPLAY' && sampleHelper) {
      const fallback = sampleHelper.buildVerifiedSampleState(Date.now());
      state = {
        ...fallback,
        runtime: { ...fallback.runtime, ...(incomingState?.runtime || {}) },
        nodeProbe: incomingState?.nodeProbe || fallback.nodeProbe,
        counts: incomingState?.counts || fallback.counts,
      };
    }

    appState = state;
    const isReplay = state.mode === 'SIMULATED_REPLAY';
    const rt = state.runtime || {};
    const snap = state.snapshot;
    const sweeper = state.sweeper || { status: 'PROTECTED', anomalyCount: 0, maxOutflowRatioPct: 0, peakWindow: null };
    const ratioPct = Number(sweeper.maxOutflowRatioPct || 0);
    const isSweeperAlert = sweeper.status === 'ALERT' || sweeper.anomalyCount > 0;
    const thresholdPct = Number(rt.sweeperThresholdPct) || 85;
    const pw = sweeper.peakWindow;

    // Topbar status & wallet key
    const walletKey = snap?.publicKey || rt.samplePublicKey || sampleHelper?.SAMPLE_KEY || '';
    const explorerUrl = snap?.explorerAccountUrl || `${rt.explorerBase || 'https://blockexplorer.minepi.com/mainnet'}/account/${walletKey}`;
    const isSampleWallet = walletKey === (rt.samplePublicKey || sampleHelper?.SAMPLE_KEY)
      && !watchStatus?.wallets?.some((w) => w.publicKey === walletKey);
    els.topbarWalletKey.textContent = `${isSampleWallet ? 'Sample: ' : ''}${shortKey(walletKey)}`;
    els.heroWalletLabel.textContent = isSampleWallet ? 'Sample wallet' : 'Wallet';
    // Mode switch & Obsidian stage replay border
    els.heroStage.classList.toggle('is-replay', isReplay);
    els.modeLiveBtn.className = isReplay ? 'mode-seg' : 'mode-seg active';
    els.modeLiveBtn.setAttribute('aria-pressed', String(!isReplay));
    els.modeReplayBtn.className = isReplay ? 'mode-seg active-replay' : 'mode-seg';
    els.modeReplayBtn.setAttribute('aria-pressed', String(isReplay));

    // Obsidian Hero Countdown + Real Balance
    const cbs = snap.claimableBalances || [];
    const readyNowCount = cbs.filter((c) => c.state === 'CLAIMABLE_NOW').length;
    els.explorerLink.href = explorerUrl;
    els.explorerLink.textContent = shortKey(walletKey);
    els.heroAvailPi.textContent = snap.isMissing ? 'balance not loaded yet' : `${formatNumber(snap.availableBalance)} Pi available`;

    const warnings = state.lockupWarnings || [];
    let lockupLabel = '';
    if (warnings.some((w) => w.severity === 'ALERT')) lockupLabel = 'WARNING \u00b7 UNLOCKS WITHIN 1 HOUR';
    else if (warnings.some((w) => w.severity === 'WARN')) lockupLabel = `WARNING \u00b7 UNLOCKS WITHIN ${rt.lockupWarnHours} HOURS`;
    els.heroEyebrowLabel.parentElement.classList.toggle('is-warning', !isReplay && Boolean(lockupLabel));

    if (snap.nextUnlock && typeof snap.nextUnlock.secondsUntilUnlock === 'number') {
      activeUnlockEpoch = snap.nextUnlock.unlockAtEpoch || (Math.floor(Date.now() / 1000) + snap.nextUnlock.secondsUntilUnlock);
      const remNow = Math.max(0, activeUnlockEpoch - Math.floor(Date.now() / 1000));
      els.countdownClock.textContent = formatDuration(remNow);
      startCountdownTick();

      els.heroEyebrowLabel.textContent = isReplay
        ? 'SAMPLE ALERT \u00b7 NOT REAL'
        : (lockupLabel || 'UNLOCK COUNTDOWN');
      els.countdownKicker.textContent = isReplay ? 'SAMPLE UNLOCK' : 'NEXT UNLOCK';
      els.heroUnlockAmount.textContent = `${formatNumber(snap.nextUnlock.amount)} Pi`;
    } else {
      activeUnlockEpoch = null;
      if (countdownTimer) clearInterval(countdownTimer);
      if (snap.isMissing) {
        els.countdownClock.textContent = 'Not loaded';
        els.heroEyebrowLabel.textContent = 'WAITING FOR PI MAINNET';
      } else {
        els.countdownClock.textContent = readyNowCount > 0 ? 'Claimable Now' : 'No Lockups';
        els.heroEyebrowLabel.textContent = readyNowCount > 0
          ? 'UNLOCKED \u00b7 CLAIMABLE NOW'
          : 'NO LOCKED BALANCES';
      }
      els.countdownKicker.textContent = 'NEXT UNLOCK';
      els.heroUnlockAmount.textContent = snap.isMissing ? '' : `${formatNumber(snap.claimableTotal)} Pi`;
    }

    // Telemetry Sparkline + Readiness Ring + Tracked Claimable Balances Table
    renderHeroTelemetryBar(state);
    renderGuardStatus();
    renderTrackedBalances(snap, explorerUrl, isSweeperAlert);

    // Tab 3: Sweeper Outflow Guard
    if (isSweeperAlert) {
      els.sweeperHeadline.className = 'sweeper-headline sweeper-alert';
      els.sweeperHeadline.textContent = `${ratioPct.toFixed(2)}% rapid outflow alert`;
      els.sweeperBadge.className = 'status-pill pill-crimson';
      els.sweeperBadge.textContent = 'Alert';

      const outPi = pw ? formatNumber(pw.outflowTotalPi) : '';
      const prePi = pw ? formatNumber(pw.preBalancePi) : '';
      els.sweeperDetailLine.innerHTML = pw
        ? `<strong class="mono">${outPi} Pi</strong> was sent out in one 60-minute window, from a <span class="mono">${prePi} Pi</span> pre-window balance (exceeds ${thresholdPct}% threshold).`
        : `Rapid outflow of ${ratioPct.toFixed(2)}% exceeded the ${thresholdPct}% alert threshold.`;
    } else {
      const view = currentGuardView();
      els.sweeperHeadline.className = `sweeper-headline${view.isHealthy ? ' sweeper-ok' : ''}`;
      els.sweeperHeadline.textContent = view.isHealthy ? 'No drain found at the last check' : 'No good recent check';
      els.sweeperBadge.className = `status-pill ${view.isWatching ? 'pill-emerald' : 'pill-neutral'}`;
      els.sweeperBadge.textContent = view.isWatching ? 'Watching' : 'Not Watching';

      if (pw && Number(pw.outflowTotalPi) > 0) {
        const pctStr = ratioPct === 0 ? '<0.01%' : `${ratioPct.toFixed(2)}%`;
        const txLabel = `${pw.txCount || 1} ${pw.txCount === 1 ? 'payment' : 'payments'}`;
        els.sweeperDetailLine.innerHTML = `Peak 60-minute outflow is <span class="mono">${formatSmallPi(pw.outflowTotalPi)} Pi</span> across ${escapeHtml(txLabel)} (${escapeHtml(pctStr)} of balance). Alerts fire at ${thresholdPct}% or higher to unapproved addresses.`;
      } else {
        els.sweeperDetailLine.textContent = `No rapid unapproved outflows observed in recent payment history. Alerts fire at ${thresholdPct}% or higher within 60 minutes.`;
      }
    }

    renderSweeperChart(sweeper, snap, rt);

    // Tab 3: Runtime, Horizon, Seed Counter, Node Probe
    if (els.runtimeModeDetail) {
      els.runtimeModeDetail.textContent = rt.isPreviewMode
        ? 'Stateless read-only preview (0 bytes on disk)'
        : 'SoloHost local persistent mode (SQLite volume)';
    }
    renderHorizonHealth(state.horizon);
    updateSeedBlockCounter();
    renderNodeProbeSection(state.nodeProbe, rt);

    // Tab 3: Receipt Ledger
    els.ledgerModeLabel.textContent = isReplay ? 'Simulated Replay' : 'Live Mainnet';
    els.ledgerModeLabel.className = isReplay ? 'status-pill pill-amber' : 'status-pill pill-neutral';

    const ver = state.verification || { ok: true, count: 0, message: 'Syncing chain...' };
    els.chainBadge.className = ver.ok ? 'status-pill pill-emerald' : 'status-pill pill-crimson';
    els.chainBadge.textContent = ver.message;

    const receipts = state.receipts || [];
    if (receipts.length === 0) {
      const waitText = liveRefreshStatus === 'syncing'
        ? 'Syncing verified Pi Mainnet receipts...'
        : 'Click Run Fault Replay above to seal deterministic audit receipts.';
      setHtmlIfChanged(els.ledgerTbody, `<tr><td colspan="5" class="empty-state">${escapeHtml(waitText)}</td></tr>`);
    } else {
      setHtmlIfChanged(els.ledgerTbody, receipts.map((r) => {
        const isTamperedRow = !ver.ok && ver.failedSeq === r.seq;
        const linkHtml = r.explorerUrl
          ? `<a class="card-link" href="${escapeHtml(r.explorerUrl)}" target="_blank" rel="noopener noreferrer">Explorer</a>`
          : '<span class="tranche-sub">Local only</span>';
        const currClass = isTamperedRow ? 'hash-curr hash-tampered' : 'hash-curr';
        const tamperSuffix = isTamperedRow ? ' (TAMPERED)' : '';

        return `
          <tr class="${isTamperedRow ? 'row-tampered' : ''}" data-seq="${r.seq}" tabindex="0">
            <td class="mono">#${String(r.seq).padStart(3, '0')}</td>
            <td class="event-type-cell">${escapeHtml(r.eventType)}</td>
            <td>
              <div>${escapeHtml(r.summary)}</div>
              <div class="detail-ts">${escapeHtml(String(r.createdAt || '').replace('T', ' ').slice(0, 19))} UTC</div>
            </td>
            <td class="mono">
              <div class="${currClass}" title="prev: ${escapeHtml(r.prevHash)}">${escapeHtml(shortHash(r.currHash))}${tamperSuffix}</div>
            </td>
            <td class="text-right">${linkHtml}</td>
          </tr>
        `;
      }).join(''));
    }

    renderAlertPreview(state);
  }

  // API Helpers & Actions
  async function apiRequest(path, options = {}) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.message || `HTTP ${res.status}`);
      err.data = data;
      throw err;
    }
    return data;
  }

  async function withButtonLoading(btn, busyLabel, siblingBtns, task) {
    const origHtml = btn ? btn.innerHTML : '';
    const allBtns = [btn, ...(siblingBtns || [])].filter(Boolean);
    for (const b of allBtns) b.disabled = true;
    if (btn) {
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = busyLabel;
    }

    let wakeTimer = null;
    if (els.wakeupHint) {
      els.wakeupHint.hidden = true;
      els.wakeupHint.textContent = '';
      wakeTimer = setTimeout(() => {
        els.wakeupHint.textContent = 'Connecting to Pi Mainnet Horizon...';
        els.wakeupHint.hidden = false;
      }, 6000);
    }

    try {
      return await task();
    } finally {
      if (wakeTimer) clearTimeout(wakeTimer);
      if (els.wakeupHint) {
        els.wakeupHint.hidden = true;
        els.wakeupHint.textContent = '';
      }
      if (btn) {
        btn.innerHTML = origHtml;
        btn.removeAttribute('aria-busy');
      }
      for (const b of allBtns) b.disabled = false;
    }
  }

  async function submitWatch(publicKey, triggerBtn, inputEl, hintEl, { persist = true } = {}) {
    if (enforceLocalSecretGuard(publicKey, inputEl, hintEl)) {
      return;
    }

    const validation = guard.validatePublicKey(publicKey);
    if (!validation.ok) {
      setInputHint(hintEl, 'hint-crimson', validation.message);
      showAlert('amber', 'Invalid public key', validation.message);
      return;
    }

    setInputHint(hintEl, 'hint-ok', validation.message);

    await withButtonLoading(triggerBtn, 'Watching...', [els.watchBtn, els.sampleBtn, els.quickWatchSubmit, els.quickSampleBtn], async () => {
      try {
        const data = await apiRequest('/api/watch', {
          method: 'POST',
          body: JSON.stringify({ publicKey: validation.publicKey, persist }),
        });
        liveRefreshStatus = 'live';
        hideAlert();
        setInputHint(hintEl, '', '');
        inputEl.value = '';
        renderState(data);
        const key = shortKey(validation.publicKey);
        if (data.watch.isPreviewMode) showToast(`Checked ${key} once. This preview does not keep watching.`);
        else if (!persist) showToast(`Showing ${key}. It is a sample and is not watched.`);
        else showToast(`Now watching ${key}. This continues after a restart.`);
      } catch (err) {
        if (err.data?.horizon) {
          renderHorizonHealth(err.data.horizon);
        }
        showAlert('crimson', 'Watch failed', err.message);
      }
    });
  }

  async function stopWatching(publicKey) {
    try {
      const data = await apiRequest('/api/unwatch', { method: 'POST', body: JSON.stringify({ publicKey }) });
      renderState(data);
      showToast(`Stopped watching ${shortKey(publicKey)}.`);
    } catch (err) {
      showAlert('crimson', 'Could not stop', err.message);
    }
  }

  async function submitNodeProbe(nodeTarget) {
    if (enforceLocalSecretGuard(nodeTarget, els.nodeInput, els.nodeHint)) {
      return;
    }
    const clean = String(nodeTarget || '').trim();
    if (!clean) {
      showAlert('amber', 'Node host required', 'Enter a public host such as node.example.com:31400.');
      return;
    }
    await withButtonLoading(els.nodeProbeBtn, 'Probing...', [], async () => {
      try {
        const data = await apiRequest('/api/probe', {
          method: 'POST',
          body: JSON.stringify({ nodeTarget: clean }),
        });
        if (data.state) {
          renderState(data.state);
        }
        if (data.probe) {
          renderNodeProbeSection(data.probe, data.state?.runtime || appState?.runtime || {});
        }
        if (data.probe?.status === 'BLOCKED') {
          showAlert('crimson', 'SSRF guard blocked', data.probe.message);
          showToast('SSRF guard blocked non-public probe target.');
        } else {
          hideAlert();
        }
      } catch (err) {
        showAlert('crimson', 'Probe error', err.message);
      }
    });
  }

  async function runFaultReplayAction(triggerBtn, { switchToLab = false } = {}) {
    await withButtonLoading(triggerBtn, 'Replaying...', [els.replayBtn, els.dryRunBtn, els.checklistRunReplayBtn], async () => {
      try {
        const data = await apiRequest('/api/replay/run', { method: 'POST', body: '{}' });
        setInputHint(els.guardHint, '', '');
        setInputHint(els.quickGuardHint, '', '');
        showAlert(
          'amber',
          'Sample alert:',
          'This is a made-up 90.93% drain that shows what an alert looks like. Your wallet is not touched.',
          { showReturnLive: true }
        );
        renderState(data);
        showToast('Sample alert shown. Nothing was sent.');
        if (switchToLab) {
          setActiveNav('lab');
        }
      } catch (err) {
        showAlert('crimson', 'Replay error', err.message);
      }
    });
  }

  async function switchBackToLiveMainnet() {
    try {
      const data = await apiRequest('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: 'LIVE_MAINNET' }),
      });
      hideAlert();
      renderState(data);
      showToast('Back to live Pi Mainnet data.');
    } catch (err) {
      showAlert('crimson', 'Mode switch error', err.message);
    }
  }

  async function triggerTamperTest() {
    try {
      const payload = (appState?.mode === 'SIMULATED_REPLAY' && activePreviewReceipt?.seq)
        ? { seq: activePreviewReceipt.seq }
        : {};
      const data = await apiRequest('/api/replay/tamper', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (data.state) {
        renderState(data.state);
      }
      if (data.verification && !data.verification.ok) {
        showAlert(
          'crimson',
          '1-byte tamper caught:',
          `${data.verification.message} | expected=${shortHash(data.verification.expectedHash)} actual=${shortHash(data.verification.actualHash)}. Click Verify in browser to confirm locally.`,
          { showReturnLive: true }
        );
        showToast(`Tamper caught at ${data.verification.message}. Click Verify in browser.`);
      }
    } catch (err) {
      showAlert('crimson', 'Tamper test error', err.message);
    }
  }

  // Event Listeners
  function bindSecretGuardToInput(inputEl, hintEl) {
    if (!inputEl) return;
    inputEl.addEventListener('paste', (ev) => {
      const pasted = ev.clipboardData?.getData('text') || '';
      if (pasted && enforceLocalSecretGuard(pasted, inputEl, hintEl)) {
        ev.preventDefault();
      }
    });
    inputEl.addEventListener('input', () => {
      const val = inputEl.value;
      if (!val.trim()) {
        setInputHint(hintEl, '', '');
        return;
      }
      if (enforceLocalSecretGuard(val, inputEl, hintEl)) {
        return;
      }
      const v = guard.validatePublicKey(val);
      setInputHint(hintEl, v.ok ? 'hint-ok' : '', v.message);
    });
  }

  bindSecretGuardToInput(els.keyInput, els.guardHint);
  bindSecretGuardToInput(els.quickKeyInput, els.quickGuardHint);

  els.watchForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWatch(els.keyInput.value, els.watchBtn, els.keyInput, els.guardHint);
  });

  els.quickWatchForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWatch(els.quickKeyInput.value, els.quickWatchSubmit, els.quickKeyInput, els.quickGuardHint);
  });

  els.sampleBtn.addEventListener('click', () => {
    const sampleKey = appState?.runtime?.samplePublicKey || sampleHelper?.SAMPLE_KEY;
    els.keyInput.value = '';
    setInputHint(els.guardHint, '', '');
    submitWatch(sampleKey, els.sampleBtn, els.keyInput, els.guardHint, { persist: false });
  });

  els.quickSampleBtn.addEventListener('click', () => {
    const sampleKey = appState?.runtime?.samplePublicKey || sampleHelper?.SAMPLE_KEY;
    els.quickKeyInput.value = '';
    setInputHint(els.quickGuardHint, '', '');
    submitWatch(sampleKey, els.quickSampleBtn, els.quickKeyInput, els.quickGuardHint, { persist: false });
  });

  els.dryRunBtn.addEventListener('click', () => runFaultReplayAction(els.dryRunBtn, { switchToLab: false }));
  els.replayBtn.addEventListener('click', () => runFaultReplayAction(els.replayBtn, { switchToLab: false }));
  els.checklistRunReplayBtn.addEventListener('click', () => runFaultReplayAction(els.checklistRunReplayBtn, { switchToLab: true }));

  if (els.alertReturnLiveBtn) {
    els.alertReturnLiveBtn.addEventListener('click', switchBackToLiveMainnet);
  }

  if (els.nodeInput) {
    els.nodeInput.addEventListener('paste', (ev) => {
      const pasted = ev.clipboardData?.getData('text') || '';
      if (pasted && enforceLocalSecretGuard(pasted, els.nodeInput, els.nodeHint)) {
        ev.preventDefault();
      }
    });
    els.nodeInput.addEventListener('input', () => {
      enforceLocalSecretGuard(els.nodeInput.value, els.nodeInput, els.nodeHint);
    });
  }

  if (els.nodeProbeForm) {
    els.nodeProbeForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      submitNodeProbe(els.nodeInput.value);
    });
  }

  if (els.testSeedBlockBtn) {
    els.testSeedBlockBtn.addEventListener('click', () => {
      enforceLocalSecretGuard(DEMO_TEST_MNEMONIC, null, null);
    });
  }

  if (els.checklistTestSeedBtn) {
    els.checklistTestSeedBtn.addEventListener('click', () => {
      enforceLocalSecretGuard(DEMO_TEST_MNEMONIC, els.keyInput, els.guardHint);
    });
  }

  // Mode Segmented Switch (Lab)
  els.modeLiveBtn.addEventListener('click', switchBackToLiveMainnet);

  els.modeReplayBtn.addEventListener('click', async () => {
    try {
      const data = await apiRequest('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: 'SIMULATED_REPLAY' }),
      });
      showAlert(
        'amber',
        'Sample alert:',
        'This is a made-up 90.93% drain that shows what an alert looks like. Your wallet is not touched.',
        { showReturnLive: true }
      );
      renderState(data);
    } catch (err) {
      showAlert('crimson', 'Mode switch error', err.message);
    }
  });

  // Ledger Hover / Focus Hash Linkage
  function clearChainHighlight() {
    const highlighted = els.ledgerTbody.querySelectorAll('tr.lg-chain-focus, tr.lg-chain-next');
    for (const row of highlighted) {
      row.classList.remove('lg-chain-focus', 'lg-chain-next');
    }
  }

  function applyChainHighlight(target) {
    const row = target?.closest?.('tr[data-seq]');
    if (!row) return;
    clearChainHighlight();
    row.classList.add('lg-chain-focus');
    const nextRow = row.nextElementSibling;
    if (nextRow && nextRow.hasAttribute('data-seq')) {
      nextRow.classList.add('lg-chain-next');
    }
  }

  els.ledgerTbody.addEventListener('mouseover', (ev) => applyChainHighlight(ev.target));
  els.ledgerTbody.addEventListener('focusin', (ev) => applyChainHighlight(ev.target));
  els.ledgerTbody.addEventListener('mouseout', (ev) => {
    if (!els.ledgerTbody.contains(ev.relatedTarget)) clearChainHighlight();
  });
  els.ledgerTbody.addEventListener('focusout', (ev) => {
    if (!els.ledgerTbody.contains(ev.relatedTarget)) clearChainHighlight();
  });

  // Alert preview format tabs
  for (const tabBtn of els.apTabs) {
    tabBtn.addEventListener('click', () => setActivePreviewTab(tabBtn.dataset.target));
    tabBtn.addEventListener('keydown', (ev) => {
      const idx = els.apTabs.indexOf(tabBtn);
      let nextIdx = -1;
      if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % els.apTabs.length;
      else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + els.apTabs.length) % els.apTabs.length;
      else if (ev.key === 'Home') nextIdx = 0;
      else if (ev.key === 'End') nextIdx = els.apTabs.length - 1;
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextTab = els.apTabs[nextIdx];
        setActivePreviewTab(nextTab.dataset.target);
        nextTab.focus();
      }
    });
  }

  // Ledger Actions
  els.verifyBtn.addEventListener('click', async () => {
    try {
      const mode = appState?.mode || 'LIVE_MAINNET';
      const res = await fetch(`/api/ledger/verify?mode=${encodeURIComponent(mode)}`);
      const data = await res.json();
      if (data.verification) {
        els.chainBadge.className = data.verification.ok ? 'status-pill pill-emerald' : 'status-pill pill-crimson';
        els.chainBadge.textContent = data.verification.message;
        if (data.verification.ok) {
          showAlert('emerald', 'Chain verified:', `${data.verification.message} (${data.verification.elapsedMs}ms)`);
        } else {
          showAlert('crimson', 'Tamper detected:', `${data.verification.message} (${data.verification.reason})`, { showReturnLive: true });
        }
      }
      const stateData = await apiRequest('/api/state');
      renderState(stateData);
    } catch (err) {
      showAlert('crimson', 'Verify error', err.message);
    }
  });

  els.tamperBtn.addEventListener('click', triggerTamperTest);

  els.resetReplayBtn.addEventListener('click', async () => {
    try {
      const data = await apiRequest('/api/replay/reset', { method: 'POST', body: '{}' });
      showAlert('emerald', 'Replay reset:', 'Simulated replay ledger cleared. Live wallet ledger untouched.');
      renderState(data);
      showToast('Simulated replay ledger cleared.');
    } catch (err) {
      showAlert('crimson', 'Reset error', err.message);
    }
  });

  els.exportCsvBtn.addEventListener('click', () => {
    const mode = appState?.mode || 'LIVE_MAINNET';
    window.location.href = `/api/ledger/export?format=csv&mode=${encodeURIComponent(mode)}`;
  });

  els.exportJsonBtn.addEventListener('click', () => {
    const mode = appState?.mode || 'LIVE_MAINNET';
    window.location.href = `/api/ledger/export?format=json&mode=${encodeURIComponent(mode)}`;
  });

  els.alertDismiss.addEventListener('click', () => {
    if (isDrainOnStrip) dismissedDrainIds = shownDrainIds;
    hideAlert();
    renderDrainStrip();
  });

  // Modal Helpers (Privacy / Terms)
  function openModal(title, html) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = html;
    els.modal.classList.add('open');
  }

  function closeModal() {
    els.modal.classList.remove('open');
  }

  els.footerPrivacy.addEventListener('click', (ev) => {
    ev.preventDefault();
    openModal(
      'Privacy Policy',
      `
        <p>LockGuard Desk is a login-free, read-only Pi Mainnet monitoring tool. No accounts, tracking cookies, trackers, or secret keys are collected. Stateless preview mode sets only an opaque HttpOnly session cookie (<code>lg_preview_sid</code>) to isolate each visitor's in-memory session.</p>
        <p>In <code>PREVIEW_MODE=read-only-stateless</code>, 0 bytes are persisted to disk. In SoloHost local mode, receipts and the public addresses you watch stay on your local Docker volume (<code>/data/lockguard.db</code>).</p>
        <p><a class="card-link" href="/privacy">Open full standalone /privacy page</a></p>
      `
    );
  });

  els.footerTerms.addEventListener('click', (ev) => {
    ev.preventDefault();
    openModal(
      'Terms of Service',
      `
        <p>LockGuard Desk is an independent MIT-licensed security watchtower for Pi Mainnet public keys and optional Pi Node <code>:31400</code> reachability. It does not sign transactions, hold funds, or provide financial advice.</p>
        <p>All simulated fault events carry explicit simulated labels and run in an isolated ledger. Always verify critical activity directly on Pi BlockExplorer.</p>
        <p><a class="card-link" href="/terms">Open full standalone /terms page</a></p>
      `
    );
  });

  els.modalClose.addEventListener('click', closeModal);
  els.modal.addEventListener('click', (ev) => {
    if (ev.target === els.modal) closeModal();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeModal();
  });

  // 1. Instant 0ms First Paint from verified Pi Mainnet snapshot
  if (sampleHelper) {
    renderState(sampleHelper.buildVerifiedSampleState(Date.now()));
  }

  // 2. Seamless background hydration from server + live Pi Mainnet Horizon
  async function hydrateLiveOnMount() {
    try {
      const serverState = await apiRequest('/api/state');
      if (serverState.watch.current || serverState.mode === 'SIMULATED_REPLAY') {
        liveRefreshStatus = 'live';
        renderState(serverState);
        return;
      }

      const sampleKey = serverState.runtime?.samplePublicKey || sampleHelper?.SAMPLE_KEY;
      if (!sampleKey) return;

      const liveState = await apiRequest('/api/watch', {
        method: 'POST',
        body: JSON.stringify({ publicKey: sampleKey, persist: false }),
      });
      liveRefreshStatus = 'live';
      renderState(liveState);
    } catch {
      liveRefreshStatus = 'fallback';
      if (appState) renderState(appState);
    }
  }

  // 3. Keep this screen in step with the server without a reload (SoloHost only; the preview
  //    does not watch anything, so there is nothing to follow)
  async function followWatchStatus() {
    for (;;) {
      try {
        const since = encodeURIComponent(watchStatus?.revision || '');
        const { watch } = await apiRequest(`/api/watch/status?since=${since}`, { signal: AbortSignal.timeout(30_000) });
        if (watch.isPreviewMode) {
          if (!watchStatus) applyWatchStatus(watch);
          renderGuardStatus();
          return;
        }
        if (connectionLost || watch.revision !== watchStatus?.revision) {
          renderState(await apiRequest('/api/state'));
        }
      } catch {
        connectionLost = true;
        renderGuardStatus();
        await new Promise((resolve) => { setTimeout(resolve, 2000); });
      }
    }
  }

  setInterval(renderGuardStatus, 5000);
  hydrateLiveOnMount().then(followWatchStatus);
})();
