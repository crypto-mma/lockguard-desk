// LockGuard Desk SPA controller.
// Enforces zero-secret local interception BEFORE any fetch(), maintains strict
// visual separation between LIVE MAINNET and SIMULATED REPLAY, and drives live
// telemetry, fault replay, tamper verification, and CSV/JSON audit export.

(function () {
  const guard = window.LockGuardClientGuard;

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

    lockupBadge: document.getElementById('lockup-status-badge'),
    lockupValue: document.getElementById('lockup-countdown-value'),
    lockupSummary: document.getElementById('lockup-balance-summary'),
    lockupMeta: document.getElementById('lockup-predicate-meta'),
    explorerLink: document.getElementById('explorer-account-link'),
    lockupSourceBadge: document.getElementById('lockup-source-badge'),

    sweeperBadge: document.getElementById('sweeper-status-badge'),
    sweeperValue: document.getElementById('sweeper-anomaly-value'),
    sweeperThreshold: document.getElementById('sweeper-threshold-text'),
    sweeperRatioMeta: document.getElementById('sweeper-ratio-meta'),
    seedBlocksStat: document.getElementById('seed-blocks-stat'),

    nodeBadge: document.getElementById('node-status-badge'),
    nodeValue: document.getElementById('node-latency-value'),
    nodeMeta: document.getElementById('node-probe-meta'),
    nodeDetail: document.getElementById('node-probe-detail'),
    nodeFootnote: document.getElementById('node-card-footnote'),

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
  let activeUnlockEpoch = null;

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

  function showAlert(kind, tag, message) {
    els.alertStrip.className = `alert-strip visible alert-${kind}`;
    els.alertTag.textContent = tag;
    els.alertMsg.textContent = message;
  }

  function hideAlert() {
    els.alertStrip.className = 'alert-strip';
  }

  function updateSeedBlockCounter() {
    const serverCount = appState?.counts?.serverBlockedSecrets || 0;
    const total = localBlockedCount + serverCount;
    els.seedBlocksStat.textContent = `Seed Blocks Logged: ${total} (0 bytes sent)`;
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
    if (!activeUnlockEpoch) return;
    countdownTimer = setInterval(() => {
      if (!activeUnlockEpoch) return;
      const remaining = Math.max(0, activeUnlockEpoch - Math.floor(Date.now() / 1000));
      els.lockupValue.textContent = formatDuration(remaining);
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

  function renderState(state) {
    appState = state;
    const isReplay = state.mode === 'SIMULATED_REPLAY';
    const rt = state.runtime || {};

    // Mode toggle buttons
    els.modeLiveBtn.className = isReplay ? 'mode-btn' : 'mode-btn active-live';
    els.modeLiveBtn.setAttribute('aria-pressed', String(!isReplay));
    els.modeReplayBtn.className = isReplay ? 'mode-btn active-replay' : 'mode-btn';
    els.modeReplayBtn.setAttribute('aria-pressed', String(isReplay));

    // Runtime badge & node guidance
    els.runtimeChip.textContent = rt.isPreviewMode ? 'Read-Only Preview' : 'SoloHost Local';
    els.nodeHint.textContent = rt.isPreviewMode
      ? 'Preview SSRF protection blocks RFC1918, 127.0.0.1, localhost, and link-local hosts.'
      : 'SoloHost local TCP :31400 probe. Disable NODE_PROBE_ENABLED if router lacks hairpin NAT.';

    renderHorizonHealth(state.horizon);
    updateSeedBlockCounter();

    // Card 1: Lockup Countdown
    const snap = state.snapshot;
    els.lockupSourceBadge.className = isReplay ? 'badge badge-warn' : 'badge badge-ok';
    els.lockupSourceBadge.textContent = isReplay ? 'SIMULATED REPLAY' : 'LIVE MAINNET';

    if (snap) {
      els.explorerLink.href = snap.explorerAccountUrl || `${rt.explorerBase || 'https://blockexplorer.minepi.com/mainnet'}/account/${snap.publicKey}`;
      els.lockupSummary.textContent = `${formatNumber(snap.availableBalance)} Pi Available / ${formatNumber(snap.claimableTotal)} Pi Claimable`;

      if (snap.nextUnlock && typeof snap.nextUnlock.secondsUntilUnlock === 'number') {
        activeUnlockEpoch = snap.nextUnlock.unlockAtEpoch || (Math.floor(Date.now() / 1000) + snap.nextUnlock.secondsUntilUnlock);
        els.lockupValue.textContent = formatDuration(snap.nextUnlock.secondsUntilUnlock);
        startCountdownTick();

        const hrs = snap.nextUnlock.secondsUntilUnlock / 3600;
        const warnHrs = rt.lockupWarnHours || 24;
        if (hrs <= 1) {
          els.lockupBadge.className = 'badge badge-alert';
          els.lockupBadge.textContent = 'ALERT: H-1 UNLOCK';
        } else if (hrs <= warnHrs) {
          els.lockupBadge.className = 'badge badge-warn';
          els.lockupBadge.textContent = `WARN: T-${Math.floor(hrs)}h ${Math.floor((snap.nextUnlock.secondsUntilUnlock % 3600) / 60)}m`;
        } else if (hrs <= 24 * 7) {
          els.lockupBadge.className = 'badge badge-warn';
          els.lockupBadge.textContent = `WATCH: D-${Math.ceil(hrs / 24)}`;
        } else {
          els.lockupBadge.className = 'badge badge-ok';
          els.lockupBadge.textContent = 'STATUS: LOCKED';
        }
        els.lockupMeta.textContent = `${snap.nextUnlock.predicateKind} | Next: ${formatNumber(snap.nextUnlock.amount)} Pi (${snap.nextUnlock.unlockAtIso?.slice(0, 16).replace('T', ' ')} UTC)`;
      } else {
        activeUnlockEpoch = null;
        const claimableNow = (snap.claimableBalances || []).filter((c) => c.state === 'CLAIMABLE_NOW');
        els.lockupValue.textContent = claimableNow.length > 0 ? 'CLAIMABLE' : 'NO LOCKUP';
        els.lockupBadge.className = 'badge badge-ok';
        els.lockupBadge.textContent = claimableNow.length > 0 ? 'STATUS: CLAIMABLE' : 'STATUS: CLEAR';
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
          const timing = cb.unlockAtIso
            ? `Unlocks: ${cb.unlockAtIso.slice(0, 19).replace('T', ' ')} UTC`
            : (cb.state === 'CLAIMABLE_NOW' ? 'Claimable immediately' : `Predicate: ${cb.predicateKind}`);
          return `
            <div class="claimable-item">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
                <strong class="mono">${formatNumber(cb.amount)} ${escapeHtml(cb.asset)}</strong>
                <span class="badge ${stateBadge}">${escapeHtml(cb.state)}</span>
              </div>
              <div class="mono" style="font-size:11px;color:#475569;">${escapeHtml(timing)}</div>
              <div class="mono" style="font-size:11px;color:#64748b;margin-top:2px;">predicate: ${escapeHtml(cb.predicateKind)}</div>
            </div>
          `;
        }).join('');
      } else {
        els.claimablesPanel.className = 'claimables-panel';
      }
    }

    // Card 2: Sweeper Outflow Guard
    const sweeper = state.sweeper || { status: 'PROTECTED', anomalyCount: 0, maxOutflowRatioPct: 0 };
    els.sweeperThreshold.textContent = `Threshold: >=${rt.sweeperThresholdPct || 85}% outflow outside Allowed Recipients`;
    els.sweeperRatioMeta.textContent = `Max observed outflow ratio: ${Number(sweeper.maxOutflowRatioPct || 0).toFixed(2)}%`;

    if (sweeper.status === 'ALERT' || sweeper.anomalyCount > 0) {
      els.sweeperBadge.className = 'badge badge-alert';
      els.sweeperBadge.textContent = 'ALERT: SWEEPER';
      els.sweeperValue.textContent = `${sweeper.anomalyCount} Anomaly`;
    } else {
      els.sweeperBadge.className = 'badge badge-ok';
      els.sweeperBadge.textContent = 'STATUS: PROTECTED';
      els.sweeperValue.textContent = '0 Anomalies';
    }

    // Card 3: Node :31400 Health
    const probe = state.nodeProbe || { status: rt.isPreviewMode ? 'READY_SSRF_GUARDED' : 'UNCONFIGURED' };
    if (probe.status === 'REACHABLE') {
      els.nodeBadge.className = 'badge badge-ok';
      els.nodeBadge.textContent = 'STATUS: REACHABLE';
      els.nodeValue.textContent = `${probe.latencyMs} ms`;
    } else if (probe.status === 'UNREACHABLE') {
      els.nodeBadge.className = 'badge badge-alert';
      els.nodeBadge.textContent = 'STATUS: DOWN';
      els.nodeValue.textContent = 'DOWN';
    } else if (probe.status === 'BLOCKED') {
      els.nodeBadge.className = 'badge badge-alert';
      els.nodeBadge.textContent = 'STATUS: SSRF BLOCKED';
      els.nodeValue.textContent = 'BLOCKED';
    } else if (probe.status === 'READY_SSRF_GUARDED') {
      els.nodeBadge.className = 'badge badge-ok';
      els.nodeBadge.textContent = 'STATUS: READY (SSRF GUARDED)';
      els.nodeValue.textContent = 'READY';
    } else if (probe.status === 'DISABLED') {
      els.nodeBadge.className = 'badge badge-neutral';
      els.nodeBadge.textContent = 'STATUS: DISABLED';
      els.nodeValue.textContent = 'DISABLED';
    } else {
      els.nodeBadge.className = 'badge badge-neutral';
      els.nodeBadge.textContent = `STATUS: ${probe.status || 'UNCONFIGURED'}`;
      els.nodeValue.textContent = '-- ms';
    }

    const hostLabel = probe.host ? `${probe.host}:${probe.port || 31400}` : 'No host configured';
    const checkedLabel = probe.checkedAt ? ` | Checked ${probe.checkedAt.slice(11, 19)} UTC` : '';
    els.nodeMeta.textContent = `TCP ${hostLabel}${checkedLabel}`;
    els.nodeDetail.textContent = probe.message || 'Optional TCP :31400 reachability monitor.';
    if (els.nodeFootnote) {
      els.nodeFootnote.textContent = rt.isPreviewMode
        ? 'Preview SSRF guard blocks RFC1918, loopback, link-local, and non-global IPv6 targets'
        : 'SoloHost local mode supports optional disable for non-hairpin NAT routers';
    }

    // Chain Verification Badge
    const ver = state.verification || { ok: true, count: 0, message: 'CHAIN VERIFIED: 0 RECEIPTS' };
    if (ver.ok) {
      els.chainBadge.className = 'badge badge-ok';
      els.chainBadge.textContent = ver.message;
    } else {
      els.chainBadge.className = 'badge badge-alert';
      els.chainBadge.textContent = ver.message;
    }

    // Receipt Ledger Table
    const receipts = state.receipts || [];
    if (receipts.length === 0) {
      els.ledgerTbody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-state">
            No receipts sealed yet in <strong>${isReplay ? 'SIMULATED REPLAY' : 'LIVE MAINNET'}</strong> mode.
            Click <strong>Sample Mainnet Watch</strong> or <strong>Run Fault Replay</strong>.
          </td>
        </tr>
      `;
    } else {
      els.ledgerTbody.innerHTML = receipts.map((r) => {
        const isTamperedRow = !ver.ok && ver.failedSeq === r.seq;
        const srcBadge = r.sourceMode === 'SIMULATED_REPLAY'
          ? '<span class="badge badge-warn">SIMULATED REPLAY</span>'
          : '<span class="badge badge-ok">LIVE MAINNET</span>';
        const linkHtml = r.explorerUrl
          ? `<a class="card-link" href="${escapeHtml(r.explorerUrl)}" target="_blank" rel="noopener noreferrer">BlockExplorer -&gt;</a>`
          : '<span class="mono" style="color:#64748b;">Local Receipt</span>';
        const currClass = isTamperedRow ? 'hash-curr hash-tampered' : 'hash-curr';
        const tamperSuffix = isTamperedRow ? ' (TAMPERED)' : '';

        return `
          <tr class="${isTamperedRow ? 'row-tampered' : ''}" data-seq="${r.seq}">
            <td class="mono">#${String(r.seq).padStart(3, '0')}</td>
            <td>${srcBadge}</td>
            <td class="event-type-cell">${escapeHtml(r.eventType)}</td>
            <td>
              <div>${escapeHtml(r.summary)}</div>
              <div class="detail-ts">${escapeHtml(String(r.createdAt || '').replace('T', ' ').slice(0, 19))} UTC</div>
            </td>
            <td class="mono">
              <div class="hash-prev">prev: ${escapeHtml(shortHash(r.prevHash))}</div>
              <div class="${currClass}">curr: ${escapeHtml(shortHash(r.currHash))}${tamperSuffix}</div>
            </td>
            <td>${linkHtml}</td>
          </tr>
        `;
      }).join('');
    }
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

  async function submitWatch(publicKey, nodeTarget) {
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
    els.watchBtn.disabled = true;
    els.sampleBtn.disabled = true;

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
    } catch (err) {
      if (err.data?.horizon) {
        renderHorizonHealth(err.data.horizon);
      } else {
        showAlert('crimson', 'WATCH FAILED', err.message);
      }
    } finally {
      els.watchBtn.disabled = false;
      els.sampleBtn.disabled = false;
    }
  }

  // Event Listeners
  els.keyInput.addEventListener('paste', (ev) => {
    const pasted = ev.clipboardData?.getData('text') || '';
    if (pasted && enforceLocalSecretGuard(pasted, els.keyInput)) {
      ev.preventDefault();
    }
  });

  els.keyInput.addEventListener('input', () => {
    const val = els.keyInput.value;
    if (!val.trim()) {
      els.guardHint.className = 'field-hint hint-crimson';
      els.guardHint.textContent = '24-word seed / S... secret blocked locally (0 bytes sent)';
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
      ? 'Preview SSRF protection blocks RFC1918, 127.0.0.1, localhost, and link-local hosts.'
      : 'SoloHost local TCP :31400 probe. Disable NODE_PROBE_ENABLED if router lacks hairpin NAT.';
  });

  els.watchForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWatch(els.keyInput.value, els.nodeInput.value.trim());
  });

  els.sampleBtn.addEventListener('click', () => {
    const sampleKey = appState?.runtime?.samplePublicKey || 'GBKIF7SEHC5H2GQ4I3HMAN3L4X3WJA6ONPTSM3LXFQWDWWQTCFKNCGNG';
    els.keyInput.value = sampleKey;
    submitWatch(sampleKey, els.nodeInput.value.trim());
  });

  els.replayBtn.addEventListener('click', async () => {
    els.replayBtn.disabled = true;
    try {
      const data = await apiRequest('/api/replay/run', { method: 'POST', body: '{}' });
      els.guardHint.className = 'field-hint hint-crimson';
      els.guardHint.textContent = '24-word seed / S... secret blocked locally (0 bytes sent)';
      showAlert(
        'amber',
        'SIMULATED REPLAY ACTIVE',
        'Deterministic 6-scenario fault replay sealed in isolated SIMULATED REPLAY ledger (lockup, >=85% sweeper, Node :31400 downtime recovery, Horizon 429 guard).'
      );
      renderState(data);
    } catch (err) {
      showAlert('crimson', 'REPLAY ERROR', err.message);
    } finally {
      els.replayBtn.disabled = false;
    }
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
        if (data.verification.ok) {
          els.chainBadge.className = 'badge badge-ok';
          els.chainBadge.textContent = data.verification.message;
          showAlert('teal', 'CHAIN VERIFIED', `${data.verification.message} (${data.verification.elapsedMs}ms)`);
        } else {
          els.chainBadge.className = 'badge badge-alert';
          els.chainBadge.textContent = data.verification.message;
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
      const data = await apiRequest('/api/replay/tamper', { method: 'POST', body: '{}' });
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
        <p><a class="card-link" href="/privacy">Open full standalone /privacy page -&gt;</a></p>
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
        <p><a class="card-link" href="/terms">Open full standalone /terms page -&gt;</a></p>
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

  // Initial state load
  apiRequest('/api/state')
    .then(renderState)
    .catch((err) => {
      showAlert('crimson', 'INIT ERROR', err.message);
    });
})();
