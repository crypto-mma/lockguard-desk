// LockGuard Desk SPA controller.
// Enforces zero-secret local interception BEFORE any fetch(), maintains strict
// visual separation between LIVE MAINNET and SIMULATED REPLAY, renders V1/V2/V3
// inline SVG/CSS visualizations, and verifies SHA-256 receipts locally via WebCrypto.

(function () {
  const guard = window.LockGuardClientGuard;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DEFAULT_GUARD_HINT = '24-word seed / S... secret blocked locally (0 bytes sent)';

  const els = {
    modeLiveBtn: document.getElementById('mode-live-btn'),
    modeReplayBtn: document.getElementById('mode-replay-btn'),
    horizonPill: document.getElementById('horizon-status-pill'),
    horizonDot: document.getElementById('horizon-status-dot'),
    horizonText: document.getElementById('horizon-status-text'),
    runtimeChip: document.getElementById('runtime-mode-chip'),

    alertStrip: document.getElementById('global-alert-strip'),
    alertTag: document.getElementById('global-alert-tag'),
    alertMsg: document.getElementById('global-alert-message'),
    alertDismiss: document.getElementById('global-alert-dismiss'),

    watchForm: document.getElementById('watch-form'),
    keyInput: document.getElementById('public-key-input'),
    guardHint: document.getElementById('secret-guard-hint'),
    nodeInput: document.getElementById('node-host-input'),
    nodeHint: document.getElementById('node-host-hint'),
    watchBtn: document.getElementById('watch-account-btn'),
    sampleBtn: document.getElementById('sample-watch-btn'),
    replayBtn: document.getElementById('fault-replay-btn'),
    wakeupHint: document.getElementById('watch-wakeup-hint'),

    lockupBadge: document.getElementById('lockup-status-badge'),
    lockupValue: document.getElementById('lockup-countdown-value'),
    lockupSummary: document.getElementById('lockup-balance-summary'),
    lockupTimeline: document.getElementById('lockup-timeline'),
    lockupTimelineTrack: document.getElementById('lockup-timeline-track'),
    lockupTimelineMarkers: document.getElementById('lockup-timeline-markers'),
    lockupTimelineFoot: document.getElementById('lockup-timeline-foot'),
    lockupTimelineCap: document.getElementById('lockup-timeline-cap'),
    lockupMeta: document.getElementById('lockup-predicate-meta'),
    explorerLink: document.getElementById('explorer-account-link'),
    lockupSourceBadge: document.getElementById('lockup-source-badge'),

    sweeperBadge: document.getElementById('sweeper-status-badge'),
    sweeperAnomalySub: document.getElementById('sweeper-anomaly-sub'),
    sweeperValue: document.getElementById('sweeper-anomaly-value'),
    sweeperThreshold: document.getElementById('sweeper-threshold-text'),
    sweeperRatioMeta: document.getElementById('sweeper-ratio-meta'),
    sweeperChartFig: document.getElementById('sweeper-window-chart'),
    sweeperChartSvg: document.getElementById('sweeper-chart-svg'),
    sweeperChartCap: document.getElementById('sweeper-chart-cap'),
    seedBlocksStat: document.getElementById('seed-blocks-stat'),

    nodeBadge: document.getElementById('node-status-badge'),
    nodeValue: document.getElementById('node-latency-value'),
    nodeMeta: document.getElementById('node-probe-meta'),
    nodeDetail: document.getElementById('node-probe-detail'),
    nodeFootnote: document.getElementById('node-card-footnote'),

    apNotice: document.getElementById('alert-preview-notice'),
    apTabs: Array.from(document.querySelectorAll('.lg-ap-tabs button[role="tab"]')),
    apBody: document.getElementById('alert-preview-body'),
    apMessage: document.getElementById('ap-panel-message'),
    apReceipt: document.getElementById('ap-panel-receipt'),

    ledgerModeLabel: document.getElementById('ledger-mode-label'),
    chainBadge: document.getElementById('chain-status-badge'),
    verifyBtn: document.getElementById('verify-chain-btn'),
    tamperBtn: document.getElementById('tamper-test-btn'),
    resetReplayBtn: document.getElementById('reset-replay-btn'),
    exportCsvBtn: document.getElementById('export-csv-btn'),
    exportJsonBtn: document.getElementById('export-json-btn'),
    ledgerTbody: document.getElementById('ledger-tbody'),
    claimablesPanel: document.getElementById('claimables-panel'),
    claimablesList: document.getElementById('claimables-list'),

    footerPrivacy: document.getElementById('footer-privacy-link'),
    footerTerms: document.getElementById('footer-terms-link'),
    footerZeroSecret: document.getElementById('footer-zero-secret-btn'),
    modal: document.getElementById('info-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    modalClose: document.getElementById('modal-close-btn'),
  };

  let appState = null;
  let localBlockedCount = 0;
  let countdownTimer = null;
  let countdownTicks = 0;
  let activeUnlockEpoch = null;
  let activePreviewTab = 'discord';
  let activePreviewReceipt = null;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shortHash(h) {
    if (!h || h.length < 16) return String(h || '');
    return `${h.slice(0, 8)}...${h.slice(-6)}`;
  }

  function formatNumber(n) {
    const val = Number(n) || 0;
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatDuration(sec) {
    if (sec === null || sec === undefined || !Number.isFinite(sec)) return '--:--:--';
    if (sec <= 0) return '00:00:00';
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

  function formatShortUtc(isoOrEpochSec) {
    let dt;
    if (typeof isoOrEpochSec === 'number') {
      dt = new Date(isoOrEpochSec * 1000);
    } else {
      dt = new Date(isoOrEpochSec);
    }
    if (Number.isNaN(dt.getTime())) return '';
    const mon = MONTHS[dt.getUTCMonth()];
    const day = dt.getUTCDate();
    const hh = String(dt.getUTCHours()).padStart(2, '0');
    const mm = String(dt.getUTCMinutes()).padStart(2, '0');
    return `${mon} ${day} ${hh}:${mm} UTC`;
  }

  function formatUtcHm(isoOrMs) {
    const dt = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
    if (Number.isNaN(dt.getTime())) return '';
    const hh = String(dt.getUTCHours()).padStart(2, '0');
    const mm = String(dt.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm} UTC`;
  }

  function formatHumanWait(seconds) {
    if (seconds <= 0) return 'now';
    if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} minutes`;
    const hours = Math.floor(seconds / 3600);
    if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (remHours === 0) return `${days} ${days === 1 ? 'day' : 'days'}`;
    return `${days} ${days === 1 ? 'day' : 'days'} ${remHours} ${remHours === 1 ? 'hour' : 'hours'}`;
  }

  /**
   * Mirrors server classifyLockupTier() in src/core/rules.js so badge and ledger
   * always display the exact same tier label (H-1 / T-Nh / D-1 / D-7).
   */
  function lgLockupTier(secondsUntilUnlock, warnHours = 24) {
    if (secondsUntilUnlock === null || secondsUntilUnlock === undefined) return null;
    if (secondsUntilUnlock <= 0) return 'CLAIMABLE_NOW';
    const hours = secondsUntilUnlock / 3600;
    if (hours <= 1) return 'H-1';
    if (hours <= warnHours) return `T-${Math.ceil(hours)}h`;
    if (hours <= 24) return 'D-1';
    if (hours <= 24 * 7) return 'D-7';
    return null;
  }

  /**
   * Non-linear 3-zone mapping for V1 Lockup Maturity Timeline Bar:
   * 0-1h -> 0..18%, 1-24h -> 18..50%, 24h-7d -> 50..100%.
   */
  function lgTimelineX(s) {
    const H = 3600;
    const D = 86400;
    if (s <= 0) return 0;
    if (s <= H) return (s / H) * 18;
    if (s <= D) return 18 + ((s - H) / (D - H)) * 32;
    return 50 + ((Math.min(s, 7 * D) - D) / (6 * D)) * 50;
  }

  async function lgSha256Hex(str) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function showAlert(kind, tag, message) {
    els.alertStrip.className = `alert-strip visible alert-${kind}`;
    els.alertTag.textContent = tag;
    els.alertMsg.textContent = message;
  }

  function hideAlert() {
    els.alertStrip.className = 'alert-strip';
  }

  function setGuardHintDefault() {
    els.guardHint.className = 'field-hint';
    els.guardHint.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
        <line x1="12" y1="8" x2="12" y2="12"></line>
        <line x1="12" y1="16" x2="12.01" y2="16"></line>
      </svg>
      <span>${escapeHtml(DEFAULT_GUARD_HINT)}</span>
    `;
  }

  function updateSeedBlockCounter() {
    const serverCount = appState?.counts?.serverBlockedSecrets || 0;
    const total = localBlockedCount + serverCount;
    els.seedBlocksStat.innerHTML = `Seed blocks logged: <span class="mono">${total}</span> (0 bytes sent)`;
  }

  /**
   * Immediately blocks secret keys and seed phrases locally BEFORE any fetch.
   * Works for both #public-key-input and #node-host-input.
   * Returns true if input was blocked as secret material.
   */
  function enforceLocalSecretGuard(rawValue, targetInput = els.keyInput) {
    const check = guard.detectSecretMaterial(rawValue);
    if (!check.isSecret) return false;

    if (targetInput) {
      targetInput.value = '';
    }
    localBlockedCount += 1;
    updateSeedBlockCounter();

    const hintEl = targetInput === els.nodeInput ? els.nodeHint : els.guardHint;
    hintEl.className = 'field-hint hint-crimson';
    hintEl.textContent = `BLOCKED LOCALLY: ${check.reason}`;
    showAlert('crimson', 'BLOCKED LOCALLY:', check.reason);
    return true;
  }

  function startCountdownTick() {
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTicks = 0;
    if (!activeUnlockEpoch) return;
    countdownTimer = setInterval(() => {
      if (!activeUnlockEpoch) return;
      const remaining = Math.max(0, activeUnlockEpoch - Math.floor(Date.now() / 1000));
      els.lockupValue.textContent = formatDuration(remaining);
      countdownTicks += 1;
      if (countdownTicks % 60 === 0 && appState?.snapshot) {
        renderLockupTimeline(appState.snapshot);
      }
    }, 1000);
  }

  function renderHorizonHealth(horizon) {
    if (!horizon) return;
    if (horizon.status === 'DEGRADED(Horizon)' || horizon.degraded) {
      els.horizonPill.className = 'horizon-pill degraded tabular-nums';
      els.horizonDot.className = 'dot dot-red';
      const checked = horizon.lastCheckedAt ? ` @ ${horizon.lastCheckedAt.slice(11, 19)}Z` : '';
      els.horizonText.textContent = `DEGRADED(Horizon)${checked}`;
      showAlert(
        'crimson',
        'DEGRADED(Horizon)',
        `${horizon.lastError || 'Upstream Horizon error'}. False green suppressed; exponential backoff active.`
      );
      return;
    }

    els.horizonPill.className = 'horizon-pill tabular-nums';
    els.horizonDot.className = 'dot dot-teal';
    if (horizon.status === 'OK') {
      const lat = horizon.lastLatencyMs !== null ? ` (${horizon.lastLatencyMs}ms)` : '';
      els.horizonText.textContent = `Horizon: OK${lat}`;
    } else {
      els.horizonText.textContent = 'Horizon: READY';
    }
  }

  /**
   * V1: Lockup Maturity Timeline Bar (fixed 3-zone 18fr / 32fr / 50fr CSS bar).
   */
  function renderLockupTimeline(snap) {
    const cbs = snap?.claimableBalances || [];
    const nowEpoch = Math.floor(Date.now() / 1000);
    const sevenDays = 7 * 86400;

    const within7d = [];
    let laterCount = 0;
    let claimableNowCount = 0;

    for (const cb of cbs) {
      if (cb.state === 'CLAIMABLE_NOW') {
        claimableNowCount += 1;
        continue;
      }
      if (cb.state === 'LOCKED' && typeof cb.unlockAtEpoch === 'number') {
        const s = Math.max(0, cb.unlockAtEpoch - nowEpoch);
        if (s <= sevenDays) {
          within7d.push({
            amount: Number(cb.amount) || 0,
            asset: cb.asset || 'Pi',
            unlockAtEpoch: cb.unlockAtEpoch,
            unlockAtIso: cb.unlockAtIso,
            seconds: s,
            x: lgTimelineX(s),
          });
        } else {
          laterCount += 1;
        }
      }
    }

    within7d.sort((a, b) => a.seconds - b.seconds);

    // Cluster markers within 6px of each other
    const trackWidth = els.lockupTimelineTrack?.clientWidth || 320;
    const minPct = (6 / Math.max(160, trackWidth)) * 100;
    const clusters = [];
    for (const item of within7d) {
      const prev = clusters[clusters.length - 1];
      if (prev && Math.abs(item.x - prev.x) < minPct) {
        prev.items.push(item);
      } else {
        clusters.push({ x: item.x, items: [item] });
      }
    }

    if (clusters.length === 0) {
      els.lockupTimeline.classList.remove('lg-has-focal');
      els.lockupTimelineMarkers.innerHTML = '<span class="lg-timeline-empty">No unlocks in the next 7 days</span>';
    } else {
      els.lockupTimeline.classList.add('lg-has-focal');
      els.lockupTimelineMarkers.innerHTML = clusters.map((cluster, idx) => {
        const primary = cluster.items[0];
        const zoneClass = primary.seconds <= 3600
          ? 'lg-mark-h1'
          : (primary.seconds <= 86400 ? 'lg-mark-d1' : 'lg-mark-d7');
        const utcLabel = formatShortUtc(primary.unlockAtIso || primary.unlockAtEpoch);
        const titleText = cluster.items.length === 1
          ? `${formatNumber(primary.amount)} ${primary.asset} unlocks ${utcLabel}`
          : `${cluster.items.length} unlocks near ${utcLabel}`;

        const countHtml = cluster.items.length > 1
          ? `<span class="lg-mark-count">${cluster.items.length}</span>`
          : '';

        if (idx === 0) {
          const rightClass = cluster.x > 52 ? ' lg-label-right' : '';
          return `
            <span class="lg-mark lg-mark-focal ${zoneClass}" style="left:${cluster.x.toFixed(2)}%" title="${escapeHtml(titleText)}">
              ${countHtml}
              <span class="lg-mark-label${rightClass}"><span class="mono">${formatNumber(primary.amount)} ${escapeHtml(primary.asset)}</span> &middot; ${escapeHtml(utcLabel)}</span>
            </span>
          `;
        }
        return `<span class="lg-mark ${zoneClass}" style="left:${cluster.x.toFixed(2)}%" title="${escapeHtml(titleText)}">${countHtml}</span>`;
      }).join('');
    }

    const footLeft = claimableNowCount > 0 ? `<span>${claimableNowCount} claimable now</span>` : '<span></span>';
    const footRight = laterCount > 0 ? `<span class="mono">+${laterCount} later</span>` : '<span></span>';
    els.lockupTimelineFoot.innerHTML = (claimableNowCount > 0 || laterCount > 0) ? `${footLeft}${footRight}` : '';

    // Accessible caption
    let capText;
    if (within7d.length === 0) {
      capText = 'No unlocks in the next 7 days.';
    } else {
      const next = within7d[0];
      const zoneName = next.seconds <= 3600 ? 'H-1' : (next.seconds <= 86400 ? 'D-1' : 'D-7');
      capText = `${within7d.length} ${within7d.length === 1 ? 'unlock' : 'unlocks'} in the next 7 days. Next: ${formatNumber(next.amount)} ${next.asset} in ${formatHumanWait(next.seconds)}, in the ${zoneName} zone.`;
    }
    if (claimableNowCount > 0) capText += ` ${claimableNowCount} claimable now.`;
    if (laterCount > 0) capText += ` ${laterCount} later beyond 7 days.`;
    els.lockupTimelineCap.textContent = capText;
  }

  /**
   * V2: 60-Minute Sliding-Window Sweeper Outflow Chart (inline SVG, viewBox 0 0 320 152).
   */
  function renderSweeperChart(sweeper, snap, rt) {
    const thresholdPct = Number(rt?.sweeperThresholdPct) || 85;
    const windowMinutes = Number(rt?.sweeperWindowMinutes) || 60;
    const winMs = windowMinutes * 60 * 1000;

    const X0 = 36;
    const X1 = 308;
    const W = X1 - X0;
    const Y0 = 16;
    const Y1 = 124;
    const H = Y1 - Y0;

    const mapX = (frac) => X0 + Math.max(0, Math.min(1, frac)) * W;
    const mapY = (pct) => Y1 - (Math.max(0, Math.min(100, pct)) / 100) * H;
    const threshY = mapY(thresholdPct);

    const tickFracs = [0, 0.25, 0.5, 0.75, 1];
    const xTicksSvg = tickFracs.map((f, i) => {
      const minVal = Math.round(f * windowMinutes);
      const label = i === tickFracs.length - 1 ? `${minVal} min` : String(minVal);
      const anchor = i === 0 ? 'start' : (i === tickFracs.length - 1 ? 'end' : 'middle');
      return `<text x="${mapX(f).toFixed(1)}" y="138" text-anchor="${anchor}" font-size="11" fill="var(--ink-muted)" class="lg-svg-mono">${label}</text>`;
    }).join('');

    const payments = Array.isArray(snap?.payments) ? snap.payments : [];
    const outgoing = payments.filter((p) => p.direction === 'OUT' && Number(p.amount) > 0);
    const pw = sweeper?.peakWindow || null;
    const isAlertAbove = Boolean(pw && (sweeper.status === 'ALERT' || Number(pw.ratioPct) >= thresholdPct));
    const alertLabelY = isAlertAbove ? Math.max(11, Y0 - 4) : Math.max(11, threshY - 5);

    const frameSvg = `
      <rect x="${X0}" y="${Y0}" width="${W}" height="${(threshY - Y0).toFixed(1)}" fill="var(--alert-bg)"></rect>
      <line x1="${X0}" y1="${mapY(100)}" x2="${X1}" y2="${mapY(100)}" stroke="var(--border)" stroke-width="1"></line>
      <line x1="${X0}" y1="${mapY(50)}" x2="${X1}" y2="${mapY(50)}" stroke="var(--border)" stroke-width="1"></line>
      <line x1="${X0}" y1="${mapY(0)}" x2="${X1}" y2="${mapY(0)}" stroke="var(--border)" stroke-width="1"></line>
      <line x1="${X0}" y1="${threshY.toFixed(1)}" x2="${X1}" y2="${threshY.toFixed(1)}" stroke="var(--alert)" stroke-width="1" stroke-dasharray="4 3"></line>
      <text x="${X1}" y="${alertLabelY.toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="var(--alert)">Alert at ${thresholdPct}%</text>
      <text x="30" y="${(mapY(100) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--ink-muted)" class="lg-svg-mono">100%</text>
      <text x="30" y="${(mapY(50) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--ink-muted)" class="lg-svg-mono">50%</text>
      <text x="30" y="${(mapY(0) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--ink-muted)" class="lg-svg-mono">0%</text>
      ${xTicksSvg}
    `;

    if (!pw) {
      const emptyMsg = outgoing.length === 0
        ? 'No outgoing payments in watched history'
        : 'All outflow went to allowed recipients';
      els.sweeperChartSvg.innerHTML = `
        ${frameSvg}
        <text x="${((X0 + X1) / 2).toFixed(1)}" y="78" text-anchor="middle" font-size="12" fill="var(--ink-muted)">${escapeHtml(emptyMsg)}</text>
      `;
      els.sweeperChartFig.setAttribute('aria-label', `${emptyMsg}. Alert threshold is ${thresholdPct}% over ${windowMinutes} minutes.`);
      els.sweeperChartCap.textContent = `${emptyMsg}. Alert threshold is ${thresholdPct}% over ${windowMinutes} minutes.`;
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

    // Build chronological cumulative step events [{ frac, pct, tsMs }]
    const events = [];
    if (matched.length > 0 && preBal > 0) {
      let running = 0;
      for (const m of matched) {
        running += m.amount;
        const frac = Math.max(0, Math.min(1, (m.tsMs - startMs) / winMs));
        const pct = Math.min(100, (running / preBal) * 100);
        events.push({ frac, pct, tsMs: m.tsMs });
      }
      // Align final step exactly to server ratioPct
      events[events.length - 1].pct = Math.min(100, Number(pw.ratioPct));
    } else {
      const endFrac = Number.isFinite(winEndMs) ? Math.max(0, Math.min(1, (winEndMs - startMs) / winMs)) : 0;
      events.push({ frac: endFrac, pct: Math.min(100, Number(pw.ratioPct)), tsMs: winEndMs || startMs });
    }

    // Construct step coordinates (step-after)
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

    // Area polygon under step line
    const areaD = [
      `M ${pts[0].x.toFixed(1)} ${mapY(0).toFixed(1)}`,
      ...pts.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`),
      `L ${X1} ${mapY(0).toFixed(1)} Z`,
    ].join(' ');

    // Split step segments into safe (< threshold) vs alert (>= threshold)
    const safeSegs = [];
    const alertSegs = [];
    let crossPoint = null;

    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      if (a.pct < thresholdPct && b.pct >= thresholdPct) {
        // Vertical crossing at x = a.x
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
    const focalText = `${Number(pw.ratioPct).toFixed(2)}% \u00b7 ${txCount} tx \u00b7 ${peakUtc}`;

    // Place focal label with zero collision against "Alert at 85%" on top-right
    let labelX;
    let labelY;
    let labelAnchor;
    if (dotX < 150) {
      labelX = Math.max(X0 + 8, dotX + 8);
      labelAnchor = 'start';
      labelY = isAlert ? Math.min(Y1 - 12, threshY + 16) : Math.max(Y0 + 14, peakY - 8);
    } else {
      labelX = Math.min(X1 - 6, dotX - 8);
      labelAnchor = 'end';
      labelY = isAlert ? Math.min(Y1 - 12, threshY + 16) : Math.max(Y0 + 14, peakY - 8);
    }

    const dotSvg = isAlert
      ? `<circle cx="${dotX.toFixed(1)}" cy="${dotY.toFixed(1)}" r="4" fill="var(--alert)"></circle>`
      : `<circle cx="${peakX.toFixed(1)}" cy="${peakY.toFixed(1)}" r="3.5" fill="var(--primary)"></circle>`;

    els.sweeperChartSvg.innerHTML = `
      ${frameSvg}
      <path d="${areaD}" fill="var(--primary-fixed)" opacity="0.5"></path>
      ${safeSegs.length ? `<path d="${safeSegs.join(' ')}" fill="none" stroke="var(--primary)" stroke-width="2" stroke-linejoin="miter"></path>` : ''}
      ${alertSegs.length ? `<path d="${alertSegs.join(' ')}" fill="none" stroke="var(--alert)" stroke-width="2" stroke-linejoin="miter"></path>` : ''}
      ${dotSvg}
      <text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${labelAnchor}" font-size="12" font-weight="${isAlert ? '600' : '500'}" fill="${isAlert ? 'var(--alert)' : 'var(--ink)'}">${escapeHtml(focalText)}</text>
      ${startUtc ? `<text x="${X0}" y="150" text-anchor="start" font-size="10" fill="var(--ink-muted)" class="lg-svg-mono">${escapeHtml(startUtc)}</text>` : ''}
    `;

    const summaryText = `Peak ${windowMinutes}-minute outflow was ${Number(pw.ratioPct).toFixed(2)}% of the pre-window balance, ${isAlert ? 'above' : 'below'} the ${thresholdPct}% alert line. ${txCount} ${txCount === 1 ? 'payment' : 'payments'} to ${recipCount} ${recipCount === 1 ? 'address' : 'addresses'} outside the allow list.`;
    els.sweeperChartFig.setAttribute('aria-label', summaryText);
    els.sweeperChartCap.textContent = summaryText;
  }

  /**
   * V3: Webhook Alert Preview + Local WebCrypto SHA-256 Verifier.
   */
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
    const tsLabel = formatShortUtc(r.createdAt) || String(r.createdAt || '').slice(0, 19).replace('T', ' ') + ' UTC';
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

    // Default: Discord tab (institutional slate and teal palette only)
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
      : 'Preview only. This demo server has no webhook configured.';

    const r = pickPreviewReceipt(state);
    activePreviewReceipt = r;

    if (!r) {
      els.apBody.className = 'lg-ap-body lg-ap-empty-state';
      els.apMessage.innerHTML = `
        <div class="lg-ap-empty-box">
          <span>Run Fault Replay to seal an alert and preview it here.</span>
          <button type="button" class="btn btn-secondary btn-sm lg-ap-empty-replay">Run Fault Replay</button>
        </div>
      `;
      els.apReceipt.innerHTML = '';
      els.apReceipt.hidden = true;
      const emptyBtn = els.apMessage.querySelector('.lg-ap-empty-replay');
      if (emptyBtn) emptyBtn.addEventListener('click', () => runFaultReplayAction(emptyBtn));
      return;
    }

    els.apBody.className = 'lg-ap-body';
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
        <summary>Show payload</summary>
        <pre class="mono">${escapeHtml(prettyPayload)}</pre>
      </details>
      <div class="lg-ap-verify-row">
        <button id="ap-verify-btn" type="button" class="btn btn-primary" ${secureOk ? '' : 'disabled'}>Verify in browser</button>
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
          setTimeout(() => {
            copyBtn.textContent = 'Copy';
          }, 1500);
        } catch {
          copyBtn.textContent = 'Copy';
        }
      });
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
              <p class="lg-ap-note">Nothing was sent to the server for this check.</p>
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
                  <div><span class="lg-ap-diff-label">Sealed:</span>${sealedHtml}</div>
                  <div><span class="lg-ap-diff-label">Browser:</span>${recomputedHtml}</div>
                </div>
              </div>
              <p class="lg-ap-note">Nothing was sent to the server for this check.</p>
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

  function renderState(state) {
    appState = state;
    const isReplay = state.mode === 'SIMULATED_REPLAY';
    const rt = state.runtime || {};

    // Mode toggle buttons
    els.modeLiveBtn.className = isReplay ? 'mode-btn' : 'mode-btn active-live';
    els.modeLiveBtn.setAttribute('aria-pressed', String(!isReplay));
    els.modeReplayBtn.className = isReplay ? 'mode-btn active-replay' : 'mode-btn';
    els.modeReplayBtn.setAttribute('aria-pressed', String(isReplay));

    // Ledger mode label (replaces redundant Source Mode table column)
    if (els.ledgerModeLabel) {
      els.ledgerModeLabel.textContent = isReplay ? 'Simulated replay' : 'Live mainnet';
      els.ledgerModeLabel.className = isReplay ? 'lg-mode-label lg-mode-replay' : 'lg-mode-label';
    }

    // Runtime badge & node guidance
    els.runtimeChip.textContent = rt.isPreviewMode ? 'Read-Only Preview' : 'SoloHost Local';
    els.nodeHint.textContent = rt.isPreviewMode
      ? 'Preview SSRF guard blocks RFC1918, loopback, and private hosts.'
      : 'SoloHost local TCP :31400 probe (optional disable for non-hairpin NAT).';

    renderHorizonHealth(state.horizon);
    updateSeedBlockCounter();

    // Card 1: Lockup Countdown + V1 Timeline
    const snap = state.snapshot;
    els.lockupSourceBadge.className = isReplay ? 'badge badge-warn' : 'badge badge-ok';
    els.lockupSourceBadge.textContent = isReplay ? 'Simulated replay' : 'Live mainnet';

    if (snap) {
      els.explorerLink.href = snap.explorerAccountUrl || `${rt.explorerBase || 'https://blockexplorer.minepi.com/mainnet'}/account/${snap.publicKey}`;
      els.lockupSummary.innerHTML = `<span class="mono">${formatNumber(snap.availableBalance)}</span> Pi available / <span class="mono">${formatNumber(snap.claimableTotal)}</span> Pi claimable`;

      if (snap.nextUnlock && typeof snap.nextUnlock.secondsUntilUnlock === 'number') {
        activeUnlockEpoch = snap.nextUnlock.unlockAtEpoch || (Math.floor(Date.now() / 1000) + snap.nextUnlock.secondsUntilUnlock);
        els.lockupValue.textContent = formatDuration(snap.nextUnlock.secondsUntilUnlock);
        startCountdownTick();

        const warnHrs = rt.lockupWarnHours || 24;
        const tier = lgLockupTier(snap.nextUnlock.secondsUntilUnlock, warnHrs);
        if (tier === 'H-1') {
          els.lockupBadge.className = 'badge badge-alert';
          els.lockupBadge.textContent = tier;
        } else if (tier && tier !== 'CLAIMABLE_NOW') {
          els.lockupBadge.className = 'badge badge-warn';
          els.lockupBadge.textContent = tier;
        } else if (tier === 'CLAIMABLE_NOW') {
          els.lockupBadge.className = 'badge badge-ok';
          els.lockupBadge.textContent = 'Claimable';
        } else {
          els.lockupBadge.className = 'badge badge-ok';
          els.lockupBadge.textContent = 'Locked';
        }
        const nextUtc = formatShortUtc(snap.nextUnlock.unlockAtIso || snap.nextUnlock.unlockAtEpoch);
        els.lockupMeta.innerHTML = `Predicate <span class="mono">${escapeHtml(snap.nextUnlock.predicateKind)}</span> | Next: <span class="mono">${formatNumber(snap.nextUnlock.amount)} Pi</span> (${escapeHtml(nextUtc)})`;
      } else {
        activeUnlockEpoch = null;
        if (countdownTimer) clearInterval(countdownTimer);
        const claimableNow = (snap.claimableBalances || []).filter((c) => c.state === 'CLAIMABLE_NOW');
        els.lockupValue.textContent = claimableNow.length > 0 ? 'Claimable' : 'No lockup';
        els.lockupBadge.className = 'badge badge-ok';
        els.lockupBadge.textContent = claimableNow.length > 0 ? 'Claimable' : 'Clear';
        els.lockupMeta.textContent = `${(snap.claimableBalances || []).length} claimable record(s) verified on Horizon`;
      }

      // Render Claimable Balances Breakdown
      const cbs = snap.claimableBalances || [];
      if (cbs.length > 0) {
        els.claimablesPanel.className = 'claimables-panel visible';
        els.claimablesList.innerHTML = cbs.slice(0, 6).map((cb) => {
          const stateBadge = cb.state === 'LOCKED'
            ? 'badge-warn'
            : (cb.state === 'CLAIMABLE_NOW' ? 'badge-ok' : 'badge-neutral');
          const stateText = cb.state === 'LOCKED'
            ? 'Locked'
            : (cb.state === 'CLAIMABLE_NOW' ? 'Claimable' : 'Unknown');
          const timing = cb.unlockAtIso
            ? `Unlocks: ${cb.unlockAtIso.slice(0, 19).replace('T', ' ')} UTC`
            : (cb.state === 'CLAIMABLE_NOW' ? 'Claimable immediately' : `Predicate: ${cb.predicateKind}`);
          return `
            <div class="claimable-item">
              <div class="lg-claimable-row">
                <strong class="mono">${formatNumber(cb.amount)} ${escapeHtml(cb.asset)}</strong>
                <span class="badge ${stateBadge}">${escapeHtml(stateText)}</span>
              </div>
              <div class="lg-claimable-meta mono">${escapeHtml(timing)}</div>
              <div class="lg-claimable-pred">Predicate: <span class="mono">${escapeHtml(cb.predicateKind)}</span></div>
            </div>
          `;
        }).join('');
      } else {
        els.claimablesPanel.className = 'claimables-panel';
      }
    } else {
      activeUnlockEpoch = null;
      if (countdownTimer) clearInterval(countdownTimer);
      els.lockupValue.textContent = '--:--:--';
      els.lockupBadge.className = 'badge badge-neutral';
      els.lockupBadge.textContent = 'Idle';
      els.lockupSummary.textContent = 'Click Sample Mainnet Watch to load live Pi Mainnet balances';
      els.lockupMeta.textContent = 'Horizon claimable balance predicate parser ready';
      els.claimablesPanel.className = 'claimables-panel';
    }
    renderLockupTimeline(snap);

    // Card 2: Sweeper Outflow Guard + V2 Chart
    const sweeper = state.sweeper || { status: 'PROTECTED', anomalyCount: 0, maxOutflowRatioPct: 0, peakWindow: null };
    const ratioPct = Number(sweeper.maxOutflowRatioPct || 0);
    const isSweeperAlert = sweeper.status === 'ALERT' || sweeper.anomalyCount > 0;

    els.sweeperThreshold.textContent = `Threshold: >=${rt.sweeperThresholdPct || 85}% outflow outside Allowed Recipients`;
    els.sweeperRatioMeta.textContent = `Max observed outflow ratio: ${ratioPct.toFixed(2)}%`;
    els.sweeperValue.textContent = `${ratioPct.toFixed(2)}%`;
    els.sweeperValue.className = isSweeperAlert ? 'kpi-value mono lg-kpi-alert' : 'kpi-value mono';

    if (isSweeperAlert) {
      els.sweeperBadge.className = 'badge badge-alert';
      els.sweeperBadge.textContent = 'Alert';
      els.sweeperAnomalySub.textContent = `${sweeper.anomalyCount} ${sweeper.anomalyCount === 1 ? 'anomaly' : 'anomalies'}`;
    } else {
      els.sweeperBadge.className = 'badge badge-ok';
      els.sweeperBadge.textContent = 'Protected';
      els.sweeperAnomalySub.textContent = '';
    }
    renderSweeperChart(sweeper, snap, rt);

    // Card 3: Node :31400 Health
    const probe = state.nodeProbe || { status: rt.isPreviewMode ? 'READY_SSRF_GUARDED' : 'UNCONFIGURED', host: '' };
    const hasHost = Boolean(probe.host && String(probe.host).trim());

    if (probe.status === 'DISABLED') {
      els.nodeBadge.className = 'badge badge-neutral';
      els.nodeBadge.textContent = 'Disabled';
      els.nodeValue.className = 'kpi-value';
      els.nodeValue.textContent = 'Disabled';
    } else if (!hasHost && probe.status !== 'REACHABLE' && probe.status !== 'UNREACHABLE' && probe.status !== 'BLOCKED') {
      els.nodeBadge.className = 'badge badge-neutral';
      els.nodeBadge.textContent = 'Optional';
      els.nodeValue.className = 'kpi-value';
      els.nodeValue.textContent = 'Not set';
    } else if (probe.status === 'REACHABLE') {
      els.nodeBadge.className = 'badge badge-ok';
      els.nodeBadge.textContent = 'Reachable';
      els.nodeValue.className = 'kpi-value mono';
      els.nodeValue.textContent = `${probe.latencyMs} ms`;
    } else if (probe.status === 'UNREACHABLE') {
      els.nodeBadge.className = 'badge badge-alert';
      els.nodeBadge.textContent = 'Down';
      els.nodeValue.className = 'kpi-value lg-kpi-alert';
      els.nodeValue.textContent = 'Down';
    } else if (probe.status === 'BLOCKED') {
      els.nodeBadge.className = 'badge badge-alert';
      els.nodeBadge.textContent = 'SSRF blocked';
      els.nodeValue.className = 'kpi-value lg-kpi-alert';
      els.nodeValue.textContent = 'Blocked';
    } else if (probe.status === 'READY_SSRF_GUARDED') {
      els.nodeBadge.className = 'badge badge-ok';
      els.nodeBadge.textContent = 'Ready (SSRF guarded)';
      els.nodeValue.className = 'kpi-value';
      els.nodeValue.textContent = 'Ready';
    } else {
      els.nodeBadge.className = 'badge badge-neutral';
      els.nodeBadge.textContent = 'Pending';
      els.nodeValue.className = 'kpi-value';
      els.nodeValue.textContent = 'Pending';
    }

    if (hasHost) {
      const checkedLabel = probe.checkedAt ? ` | Checked ${probe.checkedAt.slice(11, 19)} UTC` : '';
      els.nodeMeta.innerHTML = `TCP <span class="mono">${escapeHtml(probe.host)}:${escapeHtml(String(probe.port || 31400))}</span>${escapeHtml(checkedLabel)}`;
    } else {
      els.nodeMeta.textContent = 'No host configured';
    }
    els.nodeDetail.textContent = probe.message || 'Optional TCP :31400 reachability monitor.';
    if (els.nodeFootnote) {
      els.nodeFootnote.textContent = rt.isPreviewMode
        ? 'Preview SSRF guard blocks RFC1918, loopback, link-local, and non-global IPv6 targets'
        : 'SoloHost local mode supports optional disable for non-hairpin NAT routers';
    }

    // Chain Verification Badge
    const ver = state.verification || { ok: true, count: 0, message: 'CHAIN VERIFIED: 0 RECEIPTS' };
    els.chainBadge.className = ver.ok ? 'badge badge-ok' : 'badge badge-alert';
    els.chainBadge.textContent = ver.message;

    // Receipt Ledger Table (5 columns: Seq, Event Type, Details, Hash, Explorer)
    const receipts = state.receipts || [];
    if (receipts.length === 0) {
      els.ledgerTbody.innerHTML = `
        <tr class="lg-empty-row">
          <td colspan="5" class="empty-state">
            <div class="lg-empty-cta">
              <span>Run Fault Replay to seal 4 demo receipts.</span>
              <button type="button" class="btn btn-secondary btn-sm lg-empty-replay-btn">Run Fault Replay</button>
            </div>
          </td>
        </tr>
      `;
      const emptyReplayBtn = els.ledgerTbody.querySelector('.lg-empty-replay-btn');
      if (emptyReplayBtn) {
        emptyReplayBtn.addEventListener('click', () => runFaultReplayAction(emptyReplayBtn));
      }
    } else {
      els.ledgerTbody.innerHTML = receipts.map((r) => {
        const isTamperedRow = !ver.ok && ver.failedSeq === r.seq;
        const linkHtml = r.explorerUrl
          ? `<a class="card-link" href="${escapeHtml(r.explorerUrl)}" target="_blank" rel="noopener noreferrer">Explorer</a>`
          : '<span class="lg-muted">Local only</span>';
        const currClass = isTamperedRow ? 'hash-curr hash-tampered' : 'hash-curr';
        const tamperSuffix = isTamperedRow ? ' (TAMPERED)' : '';

        return `
          <tr class="${isTamperedRow ? 'row-tampered' : ''}" data-seq="${r.seq}" tabindex="0">
            <td class="mono" data-label="Seq">#${String(r.seq).padStart(3, '0')}</td>
            <td class="event-type-cell" data-label="Event">${escapeHtml(r.eventType)}</td>
            <td data-label="Details">
              <div>${escapeHtml(r.summary)}</div>
              <div class="detail-ts">${escapeHtml(String(r.createdAt || '').replace('T', ' ').slice(0, 19))} UTC</div>
            </td>
            <td class="mono" data-label="Hash">
              <div class="${currClass}" title="prev: ${escapeHtml(r.prevHash)}">${escapeHtml(shortHash(r.currHash))}${tamperSuffix}</div>
            </td>
            <td data-label="Explorer">${linkHtml}</td>
          </tr>
        `;
      }).join('');
    }

    // V3 Alert Preview (after ledger render)
    renderAlertPreview(state);
  }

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
    const origHtml = btn.innerHTML;
    const allBtns = [btn, ...(siblingBtns || [])].filter(Boolean);
    for (const b of allBtns) b.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = busyLabel;

    let wakeTimer = null;
    if (els.wakeupHint) {
      els.wakeupHint.hidden = true;
      els.wakeupHint.textContent = '';
      wakeTimer = setTimeout(() => {
        els.wakeupHint.textContent = 'Server is waking up (free tier). Usually under a minute.';
        els.wakeupHint.hidden = false;
      }, 10000);
    }

    try {
      return await task();
    } finally {
      if (wakeTimer) clearTimeout(wakeTimer);
      if (els.wakeupHint) {
        els.wakeupHint.hidden = true;
        els.wakeupHint.textContent = '';
      }
      btn.innerHTML = origHtml;
      btn.removeAttribute('aria-busy');
      for (const b of allBtns) b.disabled = false;
    }
  }

  function scrollToTelemetryOnMobile() {
    if (window.innerWidth <= 640) {
      const el = document.getElementById('telemetry');
      if (el) el.scrollIntoView({ block: 'start' });
    }
  }

  async function submitWatch(publicKey, nodeTarget, triggerBtn = els.watchBtn) {
    // 1. Local Zero-Secret check on BOTH inputs BEFORE any network request
    if (enforceLocalSecretGuard(publicKey, els.keyInput)) {
      return;
    }
    if (enforceLocalSecretGuard(nodeTarget, els.nodeInput)) {
      return;
    }

    const validation = guard.validatePublicKey(publicKey);
    if (!validation.ok) {
      els.guardHint.className = 'field-hint hint-crimson';
      els.guardHint.textContent = validation.message;
      showAlert('amber', 'INVALID PUBLIC KEY', validation.message);
      return;
    }

    els.guardHint.className = 'field-hint hint-ok';
    els.guardHint.textContent = validation.message;

    const otherBtn = triggerBtn === els.sampleBtn ? els.watchBtn : els.sampleBtn;
    await withButtonLoading(triggerBtn, 'Watching...', [otherBtn], async () => {
      try {
        const data = await apiRequest('/api/watch', {
          method: 'POST',
          body: JSON.stringify({
            publicKey: validation.publicKey,
            nodeTarget: nodeTarget || '',
          }),
        });
        hideAlert();
        renderState(data);
        scrollToTelemetryOnMobile();
      } catch (err) {
        if (err.data?.horizon) {
          renderHorizonHealth(err.data.horizon);
        } else {
          showAlert('crimson', 'WATCH FAILED', err.message);
        }
      }
    });
  }

  async function runFaultReplayAction(triggerBtn = els.replayBtn) {
    await withButtonLoading(triggerBtn, 'Replaying...', [els.replayBtn], async () => {
      try {
        const data = await apiRequest('/api/replay/run', { method: 'POST', body: '{}' });
        setGuardHintDefault();
        showAlert(
          'amber',
          'SIMULATED REPLAY ACTIVE',
          'Deterministic 6-scenario fault replay sealed in isolated SIMULATED REPLAY ledger (lockup, >=85% sweeper, Node :31400 downtime recovery, Horizon 429 guard).'
        );
        renderState(data);
        scrollToTelemetryOnMobile();
      } catch (err) {
        showAlert('crimson', 'REPLAY ERROR', err.message);
      }
    });
  }

  // Ledger row hash-chain linkage highlight (mouseover / focusin)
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

  // V3 Tab click + keyboard ArrowLeft / ArrowRight navigation
  for (const tabBtn of els.apTabs) {
    tabBtn.addEventListener('click', () => {
      setActivePreviewTab(tabBtn.dataset.target);
    });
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

  // Input & Guard Event Listeners
  els.keyInput.addEventListener('paste', (ev) => {
    const pasted = ev.clipboardData?.getData('text') || '';
    if (pasted && enforceLocalSecretGuard(pasted, els.keyInput)) {
      ev.preventDefault();
    }
  });

  els.keyInput.addEventListener('input', () => {
    const val = els.keyInput.value;
    if (!val.trim()) {
      setGuardHintDefault();
      return;
    }
    if (enforceLocalSecretGuard(val, els.keyInput)) {
      return;
    }
    const v = guard.validatePublicKey(val);
    if (v.ok) {
      els.guardHint.className = 'field-hint hint-ok';
      els.guardHint.textContent = v.message;
    } else {
      els.guardHint.className = 'field-hint';
      els.guardHint.textContent = v.message;
    }
  });

  els.nodeInput.addEventListener('paste', (ev) => {
    const pasted = ev.clipboardData?.getData('text') || '';
    if (pasted && enforceLocalSecretGuard(pasted, els.nodeInput)) {
      ev.preventDefault();
    }
  });

  els.nodeInput.addEventListener('input', () => {
    const val = els.nodeInput.value;
    if (enforceLocalSecretGuard(val, els.nodeInput)) {
      return;
    }
    const rt = appState?.runtime || {};
    els.nodeHint.className = 'field-hint';
    els.nodeHint.textContent = rt.isPreviewMode
      ? 'Preview SSRF guard blocks RFC1918, loopback, and private hosts.'
      : 'SoloHost local TCP :31400 probe (optional disable for non-hairpin NAT).';
  });

  els.watchForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWatch(els.keyInput.value, els.nodeInput.value.trim(), els.watchBtn);
  });

  els.sampleBtn.addEventListener('click', () => {
    const sampleKey = appState?.runtime?.samplePublicKey || 'GBKIF7SEHC5H2GQ4I3HMAN3L4X3WJA6ONPTSM3LXFQWDWWQTCFKNCGNG';
    els.keyInput.value = sampleKey;
    submitWatch(sampleKey, els.nodeInput.value.trim(), els.sampleBtn);
  });

  els.replayBtn.addEventListener('click', () => {
    runFaultReplayAction(els.replayBtn);
  });

  els.modeLiveBtn.addEventListener('click', async () => {
    try {
      const data = await apiRequest('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: 'LIVE_MAINNET' }),
      });
      hideAlert();
      renderState(data);
    } catch (err) {
      showAlert('crimson', 'MODE SWITCH ERROR', err.message);
    }
  });

  els.modeReplayBtn.addEventListener('click', async () => {
    try {
      const data = await apiRequest('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: 'SIMULATED_REPLAY' }),
      });
      showAlert(
        'amber',
        'SIMULATED REPLAY VIEW',
        'Viewing isolated SIMULATED REPLAY receipts. Switch back to LIVE MAINNET at any time.'
      );
      renderState(data);
    } catch (err) {
      showAlert('crimson', 'MODE SWITCH ERROR', err.message);
    }
  });

  els.verifyBtn.addEventListener('click', async () => {
    try {
      const mode = appState?.mode || 'LIVE_MAINNET';
      const res = await fetch(`/api/ledger/verify?mode=${encodeURIComponent(mode)}`);
      const data = await res.json();
      if (data.verification) {
        els.chainBadge.className = data.verification.ok ? 'badge badge-ok' : 'badge badge-alert';
        els.chainBadge.textContent = data.verification.message;
        if (data.verification.ok) {
          showAlert('teal', 'CHAIN VERIFIED', `${data.verification.message} (${data.verification.elapsedMs}ms)`);
        } else {
          showAlert('crimson', 'TAMPER DETECTED', `${data.verification.message} (${data.verification.reason})`);
        }
      }
      const stateData = await apiRequest('/api/state');
      renderState(stateData);
    } catch (err) {
      showAlert('crimson', 'VERIFY ERROR', err.message);
    }
  });

  els.tamperBtn.addEventListener('click', async () => {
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
          '1-BYTE TAMPER CAUGHT',
          `${data.verification.message} | expected=${shortHash(data.verification.expectedHash)} actual=${shortHash(data.verification.actualHash)}. Click Reset Replay to restore.`
        );
      }
    } catch (err) {
      showAlert('crimson', 'TAMPER TEST ERROR', err.message);
    }
  });

  els.resetReplayBtn.addEventListener('click', async () => {
    try {
      const data = await apiRequest('/api/replay/reset', { method: 'POST', body: '{}' });
      showAlert('teal', 'REPLAY RESET', 'Simulated replay ledger cleared. Live Mainnet ledger untouched.');
      renderState(data);
    } catch (err) {
      showAlert('crimson', 'RESET ERROR', err.message);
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

  // Modal Helpers
  function openModal(title, html) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = html;
    els.modal.classList.add('open');
  }

  function closeModal() {
    els.modal.classList.remove('open');
  }

  els.footerZeroSecret.addEventListener('click', () => {
    openModal(
      'Zero-Secret Guarantee',
      `
        <p><strong>LockGuard Desk never asks for, transmits, or stores secret keys or seed phrases.</strong></p>
        <ul>
          <li><strong>Browser-Level Block:</strong> Any <code>S...</code> Ed25519 secret seed, 12/24-word mnemonic passphrase, or 64-hex raw private key pasted into the input is wiped immediately in JavaScript before any network request is made (<strong>0 bytes sent</strong>).</li>
          <li><strong>Server Defense in Depth:</strong> The backend re-validates every request with full RFC 4648 Base32 decoding and CRC16-XMODEM checksum verification for <code>G...</code> public keys only.</li>
          <li><strong>Strict Mode Isolation:</strong> <code>LIVE MAINNET</code> data comes exclusively from <code>https://api.mainnet.minepi.com</code>; fault injection runs in an isolated <code>SIMULATED REPLAY</code> ledger.</li>
        </ul>
      `
    );
  });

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
        <p>LockGuard Desk is an independent MIT-licensed security watchtower for Pi Mainnet public keys and Pi Node <code>:31400</code> reachability. It does not sign transactions, hold funds, or provide financial advice.</p>
        <p>All simulated fault events carry explicit <code>SIMULATED REPLAY</code> badges. Always verify critical activity directly on Pi BlockExplorer.</p>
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

  // Wire initial empty-state replay button before first /api/state arrives
  const initEmptyBtn = els.ledgerTbody.querySelector('.lg-empty-replay-btn');
  if (initEmptyBtn) {
    initEmptyBtn.addEventListener('click', () => runFaultReplayAction(initEmptyBtn));
  }

  // Initial state load
  apiRequest('/api/state')
    .then(renderState)
    .catch((err) => {
      showAlert('crimson', 'INIT ERROR', err.message);
    });
})();
