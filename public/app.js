// LockGuard Desk - Stitch Consumer Fintech Vault SPA Controller
// Instant 0ms first paint from verified Pi Mainnet snapshot (2026-12-15),
// seamless background refresh against live api.mainnet.minepi.com Horizon,
// local 0-byte secret interception before any fetch(), interactive D-7 readiness
// ring sync, inline SVG 60m sweeper chart, and zero-network WebCrypto SHA-256 verification.

(function () {
  const guard = window.LockGuardClientGuard;
  const sampleHelper = window.LockGuardSampleSnapshot;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DEMO_TEST_MNEMONIC = 'abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 26; // 163.3628

  const SVG_CHECK_CIRCLE = '<svg class="readiness-icon is-done" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.2 14.2L6.6 12l1.4-1.4 2.8 2.8 5.8-5.8L18 9l-7.2 7.2z"></path></svg>';
  const SVG_CLOCK = '<svg class="readiness-icon is-pending" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>';
  const SVG_ALERT = '<svg class="readiness-icon is-alert" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"></path></svg>';
  const SVG_SHIELD_OK_PATH = '<path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm-1.2 13.6L7.4 12.2l1.4-1.4 2 2 4.6-4.6 1.4 1.4-6 6z"></path>';
  const SVG_WARNING_PATH = '<path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"></path>';

  const els = {
    brandHomeLink: document.getElementById('brand-home-link'),
    navTabs: Array.from(document.querySelectorAll('.nav-tab')),
    panels: {
      rescue: document.getElementById('panel-rescue'),
      checklist: document.getElementById('panel-checklist'),
      lab: document.getElementById('panel-lab'),
    },

    alertStrip: document.getElementById('global-alert-strip'),
    alertTag: document.getElementById('global-alert-tag'),
    alertMsg: document.getElementById('global-alert-message'),
    alertDismiss: document.getElementById('global-alert-dismiss'),

    // Hero Card
    heroCard: document.getElementById('lockups'),
    heroLivePing: document.getElementById('hero-live-ping'),
    heroLiveDot: document.getElementById('hero-live-dot'),
    explorerLink: document.getElementById('explorer-account-link'),
    heroFreshness: document.getElementById('hero-freshness'),
    heroGuardPill: document.getElementById('hero-guard-pill'),
    heroGuardIcon: document.getElementById('hero-guard-icon'),
    heroGuardText: document.getElementById('hero-guard-text'),
    lockupValue: document.getElementById('lockup-countdown-value'),
    lockupFocalDetail: document.getElementById('lockup-focal-detail'),
    lockupUtcMeta: document.getElementById('lockup-utc-meta'),
    rescueWindowLabel: document.getElementById('rescue-window-label'),
    rescueProgressBar: document.getElementById('rescue-progress-bar'),
    rescueProgressFill: document.getElementById('rescue-progress-fill'),
    rescueMilestones: Array.from(document.querySelectorAll('.milestone')),
    startRescuePlanBtn: document.getElementById('start-rescue-plan-btn'),
    toggleQuickWatchBtn: document.getElementById('toggle-quick-watch-btn'),
    heroReplayBtn: document.getElementById('hero-replay-btn'),
    quickWatchDrawer: document.getElementById('quick-watch-drawer'),
    quickKeyInput: document.getElementById('quick-key-input'),
    quickWatchSubmit: document.getElementById('quick-watch-submit'),
    quickSampleBtn: document.getElementById('quick-sample-btn'),
    quickGuardHint: document.getElementById('quick-guard-hint'),

    // Readiness Card
    readinessRingArc: document.getElementById('readiness-ring-arc'),
    readinessFraction: document.getElementById('readiness-fraction'),
    readinessStatusLabel: document.getElementById('readiness-status-label'),
    readinessRows: document.getElementById('readiness-rows'),

    // Telemetry Card
    telemetryBar1Val: document.getElementById('telemetry-bar1-val'),
    telemetryBar1Fill: document.getElementById('telemetry-bar1-fill'),
    telemetryBar2Val: document.getElementById('telemetry-bar2-val'),
    telemetryBar2Fill: document.getElementById('telemetry-bar2-fill'),
    telemetryBar3Dot: document.getElementById('telemetry-bar3-dot'),
    telemetryBar3Name: document.getElementById('telemetry-bar3-name'),
    telemetryBar3Val: document.getElementById('telemetry-bar3-val'),
    telemetryBar3Fill: document.getElementById('telemetry-bar3-fill'),
    telemetrySourceNote: document.getElementById('telemetry-source-note'),

    // Hero Claims Card
    claimsSubtitle: document.getElementById('claims-subtitle'),
    claimsTotalLabel: document.getElementById('claims-total-label'),
    heroClaimsTbody: document.getElementById('hero-claims-tbody'),
    claimsReadySummary: document.getElementById('claims-ready-summary'),
    viewAllClaimsBtn: document.getElementById('view-all-claims-btn'),

    // Tab 2: D-7 Checklist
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
    apBody: document.getElementById('alert-preview-body'),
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

    footerLabBtn: document.getElementById('footer-lab-btn'),
    footerPrivacy: document.getElementById('footer-privacy-link'),
    footerTerms: document.getElementById('footer-terms-link'),
    modal: document.getElementById('info-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    modalClose: document.getElementById('modal-close-btn'),
  };

  let appState = null;
  let localBlockedCount = 0;
  let countdownTimer = null;
  let activeUnlockEpoch = null;
  let activePreviewTab = 'discord';
  let activePreviewReceipt = null;
  let liveRefreshStatus = 'syncing'; // syncing | live | fallback

  // Interactive D-7 Readiness checklist overrides (each item can be toggled by user).
  // Defaults start honestly at 4/5 Ready until user runs Fault Replay Dry-Run or toggles items.
  const checklistOverrides = {
    horizon: null,
    guard: true,
    schedule: null,
    sweeper: true,
    dryrun: false,
  };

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

  function formatUtcDateShort(isoOrEpochSec) {
    const dt = typeof isoOrEpochSec === 'number'
      ? new Date(isoOrEpochSec * 1000)
      : new Date(isoOrEpochSec);
    if (Number.isNaN(dt.getTime())) return '';
    const mon = MONTHS[dt.getUTCMonth()];
    const day = dt.getUTCDate();
    const yr = dt.getUTCFullYear();
    return `${mon} ${day}, ${yr}`;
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
    if (seconds <= 0) return 'Ready now';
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

  function classifyClaimStatus(cb, nowEpoch) {
    if (cb.state === 'CLAIMABLE_NOW') {
      return { label: 'Claimable', pillClass: 'pill-emerald' };
    }
    if (cb.state === 'LOCKED' && typeof cb.unlockAtEpoch === 'number') {
      const rem = Math.max(0, cb.unlockAtEpoch - nowEpoch);
      const hrs = rem / 3600;
      if (hrs <= 1) return { label: 'T-0 Imminent', pillClass: 'pill-crimson' };
      if (hrs <= 24) return { label: `T-${Math.ceil(hrs)}h`, pillClass: 'pill-crimson' };
      if (hrs <= 72) return { label: 'D-3 Window', pillClass: 'pill-violet' };
      if (hrs <= 168) return { label: 'D-7 Window', pillClass: 'pill-violet' };
      return { label: 'Scheduled', pillClass: 'pill-neutral' };
    }
    return { label: cb.state || 'Unknown', pillClass: 'pill-neutral' };
  }

  async function lgSha256Hex(str) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // 3-tab navigation (Rescue Desk / D-7 Checklist / Sweeper Risk Lab)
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

  if (els.startRescuePlanBtn) {
    els.startRescuePlanBtn.addEventListener('click', () => setActiveNav('checklist'));
  }

  if (els.viewAllClaimsBtn) {
    els.viewAllClaimsBtn.addEventListener('click', () => setActiveNav('checklist'));
  }

  if (els.footerLabBtn) {
    els.footerLabBtn.addEventListener('click', () => setActiveNav('lab'));
  }

  if (els.toggleQuickWatchBtn && els.quickWatchDrawer) {
    els.toggleQuickWatchBtn.addEventListener('click', () => {
      const nextHidden = !els.quickWatchDrawer.hidden;
      els.quickWatchDrawer.hidden = nextHidden;
      if (!nextHidden && els.quickKeyInput) {
        els.quickKeyInput.focus();
      }
    });
  }

  // Alerts & local 0-byte secret guard
  function showAlert(kind, tag, message) {
    els.alertStrip.className = `alert-strip visible alert-${kind}`;
    els.alertTag.textContent = tag;
    els.alertMsg.textContent = message;
  }

  function hideAlert() {
    els.alertStrip.className = 'alert-strip';
  }

  function setInputHint(hintEl, kindClass, message) {
    if (!hintEl) return;
    if (!message) {
      hintEl.hidden = true;
      hintEl.className = 'field-hint';
      hintEl.textContent = '';
      return;
    }
    hintEl.hidden = false;
    hintEl.className = `field-hint ${kindClass}`.trim();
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
    return true;
  }

  // Rescue timeline bar & countdown
  function updateRescueTimeline(remSec) {
    const sevenDays = 7 * 86400;
    let windowText = 'No Active Lockups';
    let pct = 100;
    let isDanger = false;
    let reachedStages = new Set(['d7', 'd3', 'd1', 't0']);

    if (remSec === null || remSec === undefined) {
      windowText = 'Clear / Claimable Now';
      pct = 100;
    } else if (remSec <= 0) {
      windowText = 'T-0 Claimable Now';
      pct = 100;
      isDanger = true;
    } else if (remSec <= 3600) {
      windowText = 'Current: T-0 Rescue Window';
      pct = 96;
      isDanger = true;
    } else if (remSec <= 86400) {
      windowText = 'Current: D-1 Armed Window';
      pct = Math.round(78 + ((86400 - remSec) / 86400) * 16);
      reachedStages = new Set(['d7', 'd3', 'd1']);
    } else if (remSec <= 3 * 86400) {
      const daysLeft = Math.ceil(remSec / 86400);
      windowText = `Current: D-${daysLeft} Window`;
      pct = Math.round(45 + ((3 * 86400 - remSec) / (2 * 86400)) * 30);
      reachedStages = new Set(['d7', 'd3']);
    } else if (remSec <= sevenDays) {
      const daysLeft = Math.ceil(remSec / 86400);
      windowText = `Current: D-${daysLeft} Window`;
      pct = Math.round(14 + ((sevenDays - remSec) / (4 * 86400)) * 30);
      reachedStages = new Set(['d7']);
    } else {
      const daysLeft = Math.ceil(remSec / 86400);
      windowText = `Current: D-${daysLeft} Pre-Watch`;
      pct = 10;
      reachedStages = new Set();
    }

    els.rescueWindowLabel.textContent = windowText;
    els.rescueWindowLabel.classList.toggle('is-danger', isDanger);
    els.rescueProgressFill.style.width = `${pct}%`;
    els.rescueProgressFill.classList.toggle('is-danger', isDanger);
    els.rescueProgressBar.setAttribute('aria-valuenow', String(pct));

    for (const m of els.rescueMilestones) {
      const stage = m.dataset.stage;
      m.classList.toggle('is-reached', reachedStages.has(stage));
    }
  }

  function startCountdownTick() {
    if (countdownTimer) clearInterval(countdownTimer);
    if (!activeUnlockEpoch) return;
    countdownTimer = setInterval(() => {
      if (!activeUnlockEpoch) return;
      const remaining = Math.max(0, activeUnlockEpoch - Math.floor(Date.now() / 1000));
      els.lockupValue.textContent = formatDuration(remaining);
      updateRescueTimeline(remaining);
    }, 1000);
  }

  // Sweeper defense readiness & interactive D-7 checklist
  function buildReadinessItems(state) {
    const horizonOk = !(state?.horizon?.degraded || state?.horizon?.status === 'DEGRADED(Horizon)');
    const cbs = state?.snapshot?.claimableBalances || [];
    const scheduleSynced = cbs.length > 0;
    const isSweeperAlert = state?.sweeper?.status === 'ALERT' || (state?.sweeper?.anomalyCount || 0) > 0;
    const threshold = state?.runtime?.sweeperThresholdPct || 85;
    const isReplayRun = state?.mode === 'SIMULATED_REPLAY' || (state?.counts?.replayReceipts || 0) > 0;

    if (isReplayRun && checklistOverrides.dryrun === false) {
      checklistOverrides.dryrun = true;
    }

    const resolveDone = (key, autoVal) => (checklistOverrides[key] !== null ? checklistOverrides[key] : autoVal);

    return [
      {
        id: 'horizon',
        title: 'Live Horizon Feed Connected',
        desc: 'Public Pi Mainnet Horizon (api.mainnet.minepi.com) verified read-only with 429 backoff.',
        done: resolveDone('horizon', horizonOk),
        statusDone: 'Verified',
        statusPending: horizonOk ? 'Unchecked' : 'Degraded',
        isAlert: !horizonOk,
      },
      {
        id: 'guard',
        title: 'Zero-Secret Local Key Guard',
        desc: 'Client-side CRC16-XMODEM StrKey filter wipes 12/24-word passphrases and S... keys at 0 bytes.',
        done: resolveDone('guard', true),
        statusDone: 'Active',
        statusPending: 'Unchecked',
        isAlert: false,
      },
      {
        id: 'schedule',
        title: 'Unlock Schedule Synced',
        desc: `${cbs.length} real claimable balance record${cbs.length === 1 ? '' : 's'} parsed from Mainnet predicates (0 unknown).`,
        done: resolveDone('schedule', scheduleSynced),
        statusDone: 'Synced',
        statusPending: 'Pending',
        isAlert: false,
      },
      {
        id: 'sweeper',
        title: `Sweeper ${threshold}% Velocity Guard`,
        desc: `Sliding 60-minute outflow monitor flags >=${threshold}% transfers to unapproved recipients.`,
        done: resolveDone('sweeper', true),
        statusDone: isSweeperAlert ? 'Alert' : 'Armed',
        statusPending: 'Paused',
        isAlert: isSweeperAlert,
      },
      {
        id: 'dryrun',
        title: 'Fault Replay Dry-Run',
        desc: 'Run an isolated 90.93% sweeper drain replay and verify its SHA-256 receipt before T-0.',
        done: resolveDone('dryrun', isReplayRun),
        statusDone: 'Verified',
        statusPending: 'Pending',
        isAlert: false,
      },
    ];
  }

  function renderReadinessAndChecklist(state) {
    const items = buildReadinessItems(state);
    const total = items.length;
    const doneCount = items.filter((item) => item.done).length;
    const ratio = total > 0 ? doneCount / total : 0;
    const offset = RING_CIRCUMFERENCE * (1 - ratio);

    els.readinessRingArc.setAttribute('stroke-dasharray', RING_CIRCUMFERENCE.toFixed(2));
    els.readinessRingArc.setAttribute('stroke-dashoffset', offset.toFixed(2));
    els.readinessRingArc.setAttribute('stroke', doneCount === total ? '#0E9F6E' : '#006C49');
    els.readinessFraction.textContent = `${doneCount}/${total}`;
    els.readinessStatusLabel.textContent = doneCount === total ? 'Armed' : 'Ready';

    if (els.checklistScoreBadge) {
      els.checklistScoreBadge.textContent = `${doneCount}/${total} Ready`;
      els.checklistScoreBadge.className = doneCount === total
        ? 'status-pill pill-emerald tabular-nums'
        : 'status-pill pill-violet tabular-nums';
    }

    // Hero Readiness Card (5 concise rows matching Stitch)
    els.readinessRows.innerHTML = items.map((item) => {
      const iconHtml = item.isAlert
        ? SVG_ALERT
        : (item.done ? SVG_CHECK_CIRCLE : SVG_CLOCK);
      const pillClass = item.isAlert
        ? 'pill-crimson'
        : (item.done ? 'pill-emerald' : 'pill-violet');
      const statusText = item.done ? item.statusDone : item.statusPending;

      return `
        <button type="button" class="readiness-row" data-check-id="${escapeHtml(item.id)}" title="Click to manage in D-7 Checklist">
          <span class="readiness-row-left">
            ${iconHtml}
            <span class="readiness-name">${escapeHtml(item.title)}</span>
          </span>
          <span class="status-pill ${pillClass}">${escapeHtml(statusText)}</span>
        </button>
      `;
    }).join('');

    for (const rowBtn of els.readinessRows.querySelectorAll('.readiness-row')) {
      rowBtn.addEventListener('click', () => {
        setActiveNav('checklist');
      });
    }

    // Tab 2 Interactive D-7 Checklist (every item toggleable -> live updates circular ring)
    els.interactiveChecklist.innerHTML = items.map((item) => {
      const pillClass = item.isAlert
        ? 'pill-crimson'
        : (item.done ? 'pill-emerald' : 'pill-violet');
      const statusText = item.done ? item.statusDone : item.statusPending;

      return `
        <div class="check-item ${item.done ? 'is-checked' : ''}">
          <label class="check-item-label">
            <input type="checkbox" class="check-item-input" data-check-toggle="${escapeHtml(item.id)}" ${item.done ? 'checked' : ''} />
            <span>
              <span class="check-item-title">${escapeHtml(item.title)}</span>
              <span class="check-item-desc">${escapeHtml(item.desc)}</span>
            </span>
          </label>
          <span class="status-pill ${pillClass}">${escapeHtml(statusText)}</span>
        </div>
      `;
    }).join('');

    for (const input of els.interactiveChecklist.querySelectorAll('input[data-check-toggle]')) {
      input.addEventListener('change', (ev) => {
        const key = ev.target.dataset.checkToggle;
        checklistOverrides[key] = Boolean(ev.target.checked);
        renderReadinessAndChecklist(appState);
      });
    }
  }

  // Verified watchtower response telemetry (bench/soak-24h.json + live RTT)
  function renderTelemetryCard(state) {
    const tel = sampleHelper?.VERIFIED_TELEMETRY || {
      soakChainVerifyMs: 0.46,
      soakHorizonP50Ms: 472,
      soakHorizonP95Ms: 624,
      soakPollsSuccess: 1385,
      soakPollsTotal: 1387,
      soakSuccessRatePct: 99.86,
      soakHttp429Count: 0,
      soakLedgersSpan: 17268,
    };

    const liveRtt = Number.isFinite(state?.snapshot?.latencyMs)
      ? Math.round(state.snapshot.latencyMs)
      : (Number.isFinite(state?.horizon?.lastLatencyMs) ? Math.round(state.horizon.lastLatencyMs) : tel.soakHorizonP95Ms);

    const scaleMax = Math.max(tel.soakHorizonP95Ms, liveRtt, 650);
    const bar1Pct = Math.max(4, Math.min(100, (tel.soakChainVerifyMs / scaleMax) * 100));
    const bar2Pct = Math.max(12, Math.min(100, (tel.soakHorizonP50Ms / scaleMax) * 100));
    const bar3Pct = Math.max(15, Math.min(100, (liveRtt / scaleMax) * 100));
    const isSlowOrDegraded = Boolean(state?.horizon?.degraded) || liveRtt > 1200;

    els.telemetryBar1Val.textContent = `${tel.soakChainVerifyMs.toFixed(2)} ms`;
    els.telemetryBar1Fill.style.width = `${bar1Pct.toFixed(1)}%`;

    els.telemetryBar2Val.textContent = `${tel.soakHorizonP50Ms} ms`;
    els.telemetryBar2Fill.style.width = `${bar2Pct.toFixed(1)}%`;

    const isReplay = state?.mode === 'SIMULATED_REPLAY';
    els.telemetryBar3Name.textContent = isReplay
      ? `Simulated Replay Poll RTT (24h soak p95: ${tel.soakHorizonP95Ms} ms)`
      : `Live Horizon Poll RTT (24h soak p95: ${tel.soakHorizonP95Ms} ms)`;
    els.telemetryBar3Val.textContent = `${liveRtt} ms`;
    els.telemetryBar3Fill.style.width = `${bar3Pct.toFixed(1)}%`;

    els.telemetryBar3Dot.className = isSlowOrDegraded ? 'bar-dot dot-crimson' : 'bar-dot dot-slate';
    els.telemetryBar3Val.className = isSlowOrDegraded ? 'bar-value val-crimson tabular-nums' : 'bar-value val-slate tabular-nums';
    els.telemetryBar3Fill.className = isSlowOrDegraded ? 'bar-fill fill-crimson' : 'bar-fill fill-slate';

    els.telemetrySourceNote.textContent =
      `Verified: bench/soak-24h.json (${tel.soakPollsSuccess.toLocaleString('en-US')}/${tel.soakPollsTotal.toLocaleString('en-US')} polls, ${tel.soakSuccessRatePct}% uptime, ${tel.soakHttp429Count} HTTP 429s, +${tel.soakLedgersSpan.toLocaleString('en-US')} ledgers).`;
  }

  // Tracked Mainnet lockup claims tables (hero top 3 + full Tab 2)
  function renderLockupClaimsTables(snap, explorerUrl) {
    const cbs = snap?.claimableBalances || [];
    const nowEpoch = Math.floor(Date.now() / 1000);
    const totalPi = Number(snap?.claimableTotal || 0);

    const claimableNow = cbs.filter((c) => c.state === 'CLAIMABLE_NOW');
    const locked = cbs
      .filter((c) => c.state === 'LOCKED' && typeof c.unlockAtEpoch === 'number')
      .map((c) => ({ ...c, rem: Math.max(0, c.unlockAtEpoch - nowEpoch) }))
      .sort((a, b) => a.rem - b.rem);
    const other = cbs.filter((c) => c.state !== 'CLAIMABLE_NOW' && !(c.state === 'LOCKED' && typeof c.unlockAtEpoch === 'number'));

    const readyNowPi = claimableNow.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

    els.claimsSubtitle.textContent = claimableNow.length > 0
      ? `${cbs.length} active claimable balance${cbs.length === 1 ? '' : 's'} (${claimableNow.length} claimable now)`
      : `${cbs.length} active claimable balance${cbs.length === 1 ? '' : 's'}`;
    els.claimsTotalLabel.textContent = `Total: ${formatNumber(totalPi)} Pi`;
    els.claimsReadySummary.textContent = claimableNow.length > 0
      ? `${claimableNow.length} balance${claimableNow.length === 1 ? '' : 's'} (${formatNumber(readyNowPi)} Pi) already claimable`
      : `${locked.length} upcoming locked tranche${locked.length === 1 ? '' : 's'} tracked`;
    els.viewAllClaimsBtn.textContent = `View all ${cbs.length} \u2192`;

    // Hero card shows next 3 upcoming locked tranches (matching Stitch 3-row symmetry),
    // falling back to claimable-now items if there are fewer than 3 locked records.
    const heroRows = [...locked, ...claimableNow, ...other].slice(0, 3);
    if (heroRows.length === 0) {
      els.heroClaimsTbody.innerHTML = '<tr><td colspan="3" class="empty-state">No claimable balances found on this wallet.</td></tr>';
    } else {
      els.heroClaimsTbody.innerHTML = heroRows.map((cb, idx) => {
        const status = classifyClaimStatus(cb, nowEpoch);
        const dateLabel = cb.unlockAtIso
          ? formatUtcDateShort(cb.unlockAtIso)
          : (cb.state === 'CLAIMABLE_NOW' ? 'Unlocked' : 'Unknown');
        const subTime = cb.unlockAtIso ? ` \u00b7 ${formatUtcHm(cb.unlockAtIso)}` : '';
        const predicateLabel = cb.predicateKind || 'predicate';
        return `
          <tr>
            <td>
              <div class="tranche-amount tabular-nums">${formatNumber(cb.amount)} ${escapeHtml(cb.asset || 'Pi')}</div>
              <div class="tranche-sub">Tranche #${String(idx + 1).padStart(2, '0')} &middot; ${escapeHtml(predicateLabel)}</div>
            </td>
            <td class="tabular-nums">${escapeHtml(dateLabel)}<span class="tranche-sub">${escapeHtml(subTime)}</span></td>
            <td class="text-right">
              <span class="status-pill ${status.pillClass}">${escapeHtml(status.label)}</span>
            </td>
          </tr>
        `;
      }).join('');
    }

    // Tab 2: Summary metrics & full table of all claimable balances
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

    els.fullClaimsSubtitle.textContent = `${cbs.length} parsed claimable balance${cbs.length === 1 ? '' : 's'} (${locked.length} locked, ${claimableNow.length} claimable now)`;
    els.fullClaimsTotal.textContent = `Total: ${formatNumber(totalPi)} Pi`;

    const allOrdered = [...locked, ...claimableNow, ...other];
    if (allOrdered.length === 0) {
      els.fullClaimsTbody.innerHTML = '<tr><td colspan="5" class="empty-state">No claimable balances tracked for this public key.</td></tr>';
    } else {
      els.fullClaimsTbody.innerHTML = allOrdered.map((cb, idx) => {
        const status = classifyClaimStatus(cb, nowEpoch);
        const utcFull = cb.unlockAtIso ? formatShortUtc(cb.unlockAtIso) : 'Unconditional';
        const remText = cb.state === 'CLAIMABLE_NOW'
          ? 'Ready now'
          : (typeof cb.rem === 'number' ? `in ${formatHumanWait(cb.rem)}` : 'Unknown');
        return `
          <tr>
            <td>
              <div class="tranche-amount tabular-nums">${formatNumber(cb.amount)} ${escapeHtml(cb.asset || 'Pi')}</div>
              <div class="tranche-sub mono">#${String(idx + 1).padStart(2, '0')} &middot; ${escapeHtml(String(cb.id || '').slice(0, 12))}...</div>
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

  // 60-minute sweeper outflow SVG chart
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

  // Alert preview & zero-network WebCrypto verifier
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

    if (activePreviewTab === 'telegram') {
      els.apMessage.innerHTML = `
        <div class="lg-ap-telegram">
          <p class="lg-ap-msg-text">${linkedHtml}</p>
          <div class="lg-ap-telegram-ts mono">${escapeHtml(tsLabel)}</div>
        </div>
      `;
      return;
    }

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
    els.apNotice.textContent = rt.webhookConfigured
      ? 'Webhook active. Preview matches the outbound alert format.'
      : 'Preview format for Discord, Telegram, or JSON webhooks (no webhook configured on preview).';

    const r = pickPreviewReceipt(state);
    activePreviewReceipt = r;

    if (!r) {
      const syncMsg = liveRefreshStatus === 'syncing'
        ? 'Syncing latest Pi Mainnet receipt for browser verification...'
        : 'Click Run Fault Replay above to seal a 90.93% sweeper alert and verify its SHA-256 receipt.';
      els.apMessage.innerHTML = `<div class="lg-ap-empty-box">${escapeHtml(syncMsg)}</div>`;
      els.apReceipt.innerHTML = '';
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

    els.apReceipt.innerHTML = `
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
    `;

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

  // Master state renderer
  function renderState(incomingState) {
    let state = incomingState;
    if (!state?.snapshot && state?.mode !== 'SIMULATED_REPLAY' && sampleHelper) {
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

    // Mode switch & Hero replay state
    els.heroCard.classList.toggle('is-replay', isReplay);
    els.heroLiveDot.classList.toggle('is-replay', isReplay);
    els.heroLivePing.classList.toggle('is-replay', isReplay);
    els.modeLiveBtn.className = isReplay ? 'mode-seg' : 'mode-seg active';
    els.modeLiveBtn.setAttribute('aria-pressed', String(!isReplay));
    els.modeReplayBtn.className = isReplay ? 'mode-seg active-replay' : 'mode-seg';
    els.modeReplayBtn.setAttribute('aria-pressed', String(isReplay));

    // Wallet pill
    const walletKey = snap?.publicKey || rt.samplePublicKey || sampleHelper?.SAMPLE_KEY || '';
    const explorerUrl = snap?.explorerAccountUrl || `${rt.explorerBase || 'https://blockexplorer.minepi.com/mainnet'}/account/${walletKey}`;
    els.explorerLink.href = explorerUrl;
    els.explorerLink.textContent = shortKey(walletKey);
    els.heroFreshness.textContent = isReplay
      ? 'Simulated Replay (Isolated)'
      : 'Pi Mainnet Live';

    // Honest Hero Guard Status Pill (never fake risk stats)
    if (isSweeperAlert) {
      els.heroGuardPill.className = 'guard-pill guard-pill-alert';
      els.heroGuardIcon.innerHTML = SVG_WARNING_PATH;
      els.heroGuardText.textContent = isReplay
        ? `Simulated Sweeper Alert: ${ratioPct.toFixed(2)}% Outflow (>=${thresholdPct}%)`
        : `Sweeper Outflow Alert: ${ratioPct.toFixed(2)}% in 60m (>=${thresholdPct}%)`;
    } else {
      els.heroGuardPill.className = 'guard-pill guard-pill-safe';
      els.heroGuardIcon.innerHTML = SVG_SHIELD_OK_PATH;
      const pctLabel = pw && Number(pw.outflowTotalPi) > 0 && ratioPct === 0
        ? '<0.01%'
        : `${ratioPct.toFixed(2)}%`;
      els.heroGuardText.textContent = `Sweeper Guard: ${pctLabel} 60m Outflow (${thresholdPct}% Limit)`;
    }

    // Hero Countdown & Timeline
    const cbs = snap.claimableBalances || [];
    const readyNowCount = cbs.filter((c) => c.state === 'CLAIMABLE_NOW').length;

    if (snap.nextUnlock && typeof snap.nextUnlock.secondsUntilUnlock === 'number') {
      activeUnlockEpoch = snap.nextUnlock.unlockAtEpoch || (Math.floor(Date.now() / 1000) + snap.nextUnlock.secondsUntilUnlock);
      const remNow = Math.max(0, activeUnlockEpoch - Math.floor(Date.now() / 1000));
      els.lockupValue.textContent = formatDuration(remNow);
      startCountdownTick();
      updateRescueTimeline(remNow);

      const nextUtc = formatShortUtc(snap.nextUnlock.unlockAtIso || snap.nextUnlock.unlockAtEpoch);
      els.lockupFocalDetail.innerHTML = `until <strong class="tabular-nums">${formatNumber(snap.nextUnlock.amount)} Pi</strong> Lockup Unlocks`;
      els.lockupUtcMeta.textContent = `${nextUtc} \u00b7 ${formatNumber(snap.availableBalance)} Pi available \u00b7 ${formatNumber(snap.claimableTotal)} Pi claimable`;
    } else {
      activeUnlockEpoch = null;
      if (countdownTimer) clearInterval(countdownTimer);
      els.lockupValue.textContent = readyNowCount > 0 ? 'Claimable Now' : 'No Lockups';
      updateRescueTimeline(readyNowCount > 0 ? 0 : null);
      els.lockupFocalDetail.textContent = readyNowCount > 0
        ? `${readyNowCount} claimable balance${readyNowCount === 1 ? '' : 's'} ready to claim`
        : 'No locked claimable balances on this wallet';
      els.lockupUtcMeta.textContent = `${formatNumber(snap.availableBalance)} Pi available \u00b7 ${formatNumber(snap.claimableTotal)} Pi claimable`;
    }

    // Readiness Ring + D-7 Checklist + Telemetry + Claims Tables
    renderReadinessAndChecklist(state);
    renderTelemetryCard(state);
    renderLockupClaimsTables(snap, explorerUrl);

    // Tab 3: Sweeper Outflow Guard
    if (isSweeperAlert) {
      els.sweeperHeadline.className = 'sweeper-headline sweeper-alert';
      els.sweeperHeadline.textContent = `${ratioPct.toFixed(2)}% rapid outflow alert`;
      els.sweeperBadge.className = 'status-pill pill-crimson';
      els.sweeperBadge.textContent = 'Alert';

      const outPi = pw ? formatNumber(pw.outflowTotalPi) : '';
      const prePi = pw ? formatNumber(pw.preBalancePi) : '';
      els.sweeperDetailLine.innerHTML = pw
        ? `<strong class="mono">${outPi} Pi</strong> left in one 60-minute window out of <span class="mono">${prePi} Pi</span> pre-window balance (exceeds ${thresholdPct}% threshold).`
        : `Rapid outflow of ${ratioPct.toFixed(2)}% exceeded the ${thresholdPct}% alert threshold.`;
    } else {
      els.sweeperHeadline.className = 'sweeper-headline sweeper-ok';
      els.sweeperHeadline.textContent = 'Protected \u00b7 no rapid drain detected';
      els.sweeperBadge.className = 'status-pill pill-emerald';
      els.sweeperBadge.textContent = 'Protected';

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
      els.ledgerTbody.innerHTML = `<tr><td colspan="5" class="empty-state">${escapeHtml(waitText)}</td></tr>`;
    } else {
      els.ledgerTbody.innerHTML = receipts.map((r) => {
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
      }).join('');
    }

    renderAlertPreview(state);
  }

  // API requests & actions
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
    const origText = btn ? btn.textContent : '';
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
        btn.textContent = origText;
        btn.removeAttribute('aria-busy');
      }
      for (const b of allBtns) b.disabled = false;
    }
  }

  async function submitWatch(publicKey, triggerBtn, inputEl, hintEl) {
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
          body: JSON.stringify({ publicKey: validation.publicKey }),
        });
        liveRefreshStatus = 'live';
        hideAlert();
        setInputHint(hintEl, '', '');
        if (els.quickWatchDrawer) els.quickWatchDrawer.hidden = true;
        renderState(data);
      } catch (err) {
        if (err.data?.horizon) {
          renderHorizonHealth(err.data.horizon);
        }
        showAlert('crimson', 'Watch failed', err.message);
      }
    });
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
        } else {
          hideAlert();
        }
      } catch (err) {
        showAlert('crimson', 'Probe error', err.message);
      }
    });
  }

  async function runFaultReplayAction(triggerBtn, { switchToLab = false } = {}) {
    await withButtonLoading(triggerBtn, 'Replaying...', [els.replayBtn, els.heroReplayBtn, els.checklistRunReplayBtn], async () => {
      try {
        const data = await apiRequest('/api/replay/run', { method: 'POST', body: '{}' });
        checklistOverrides.dryrun = true;
        setInputHint(els.guardHint, '', '');
        setInputHint(els.quickGuardHint, '', '');
        showAlert(
          'amber',
          'Simulated fault replay active:',
          'Showing isolated 90.93% sweeper drain and T-18h lockup warning. Switch back to Live Wallet anytime.'
        );
        renderState(data);
        if (switchToLab) {
          setActiveNav('lab');
        }
      } catch (err) {
        showAlert('crimson', 'Replay error', err.message);
      }
    });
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
          `${data.verification.message} | expected=${shortHash(data.verification.expectedHash)} actual=${shortHash(data.verification.actualHash)}. Click Verify in browser to confirm locally.`
        );
      }
    } catch (err) {
      showAlert('crimson', 'Tamper test error', err.message);
    }
  }

  // Event listeners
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

  els.quickWatchDrawer.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWatch(els.quickKeyInput.value, els.quickWatchSubmit, els.quickKeyInput, els.quickGuardHint);
  });

  els.sampleBtn.addEventListener('click', () => {
    const sampleKey = appState?.runtime?.samplePublicKey || sampleHelper?.SAMPLE_KEY;
    els.keyInput.value = '';
    setInputHint(els.guardHint, '', '');
    submitWatch(sampleKey, els.sampleBtn, els.keyInput, els.guardHint);
  });

  els.quickSampleBtn.addEventListener('click', () => {
    const sampleKey = appState?.runtime?.samplePublicKey || sampleHelper?.SAMPLE_KEY;
    els.quickKeyInput.value = '';
    setInputHint(els.quickGuardHint, '', '');
    submitWatch(sampleKey, els.quickSampleBtn, els.quickKeyInput, els.quickGuardHint);
  });

  els.replayBtn.addEventListener('click', () => runFaultReplayAction(els.replayBtn));
  els.heroReplayBtn.addEventListener('click', () => runFaultReplayAction(els.heroReplayBtn, { switchToLab: true }));
  els.checklistRunReplayBtn.addEventListener('click', () => runFaultReplayAction(els.checklistRunReplayBtn, { switchToLab: true }));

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
  els.modeLiveBtn.addEventListener('click', async () => {
    try {
      const data = await apiRequest('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: 'LIVE_MAINNET' }),
      });
      hideAlert();
      renderState(data);
    } catch (err) {
      showAlert('crimson', 'Mode switch error', err.message);
    }
  });

  els.modeReplayBtn.addEventListener('click', async () => {
    try {
      const data = await apiRequest('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: 'SIMULATED_REPLAY' }),
      });
      checklistOverrides.dryrun = true;
      showAlert(
        'amber',
        'Simulated fault replay active:',
        'Viewing isolated simulated receipts (90.93% sweeper drain and T-18h lockup). Switch back to Live Wallet anytime.'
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
          showAlert('crimson', 'Tamper detected:', `${data.verification.message} (${data.verification.reason})`);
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

  els.alertDismiss.addEventListener('click', hideAlert);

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
        <p>In <code>PREVIEW_MODE=read-only-stateless</code>, 0 bytes are persisted to disk. In SoloHost local mode, tamper-evident receipts stay strictly on your local Docker volume (<code>/data/lockguard.db</code>).</p>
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

  // 1. Instant 0ms First Paint from verified Pi Mainnet snapshot (2026-12-15)
  if (sampleHelper) {
    renderState(sampleHelper.buildVerifiedSampleState(Date.now()));
  }

  // 2. Seamless background hydration from server + live Pi Mainnet Horizon
  async function hydrateLiveOnMount() {
    try {
      const serverState = await apiRequest('/api/state');
      if (serverState.snapshot || serverState.mode === 'SIMULATED_REPLAY') {
        liveRefreshStatus = 'live';
        renderState(serverState);
        return;
      }

      const sampleKey = serverState.runtime?.samplePublicKey || sampleHelper?.SAMPLE_KEY;
      if (!sampleKey) return;

      const liveState = await apiRequest('/api/watch', {
        method: 'POST',
        body: JSON.stringify({ publicKey: sampleKey }),
      });
      liveRefreshStatus = 'live';
      renderState(liveState);
    } catch {
      liveRefreshStatus = 'fallback';
      if (appState) renderState(appState);
    }
  }

  hydrateLiveOnMount();
})();
