// Turns the server's watch status into the words on the screen.
// Every status text comes from here, so nothing can claim to be watching when it is not.

(function (global) {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function shortKey(key) {
    const s = String(key || '');
    return s.length <= 14 ? s : `${s.slice(0, 6)}...${s.slice(-4)}`;
  }

  function formatPi(n) {
    return (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatUtc(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (x) => String(x).padStart(2, '0');
    return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
  }

  function formatAge(ms) {
    const sec = Math.max(0, Math.round(ms / 1000));
    if (sec < 90) return `${sec}s ago`;
    if (sec < 5400) return `${Math.round(sec / 60)} min ago`;
    return `${Math.round(sec / 3600)}h ago`;
  }

  function describeWebhook(webhook) {
    if (!webhook?.configured) {
      return { tone: 'off', text: 'Outside alerts are off because no webhook is set. Warnings show on this screen only.' };
    }
    if (webhook.lastOk === false) {
      return { tone: 'bad', text: `The last webhook message was not delivered. ${webhook.lastError || ''} Check WEBHOOK_URL in the settings.` };
    }
    if (webhook.lastOk === true) {
      return { tone: 'on', text: `Outside alerts are on. Last webhook message delivered ${formatUtc(webhook.lastAttemptAt)}.` };
    }
    return { tone: 'on', text: 'Outside alerts are on. Warnings show here and go to your webhook. None sent yet.' };
  }

  /**
   * @param watch    status object from /api/state or /api/watch/status (null before the first answer)
   * @param options  elapsedMs since that answer arrived, connectionLost, peakRatioPct, hasOutflow
   */
  function describeWatch(watch, { elapsedMs = 0, connectionLost = false, peakRatioPct = 0, hasOutflow = false } = {}) {
    const current = watch?.current || null;
    const ageMs = Number.isFinite(current?.lastOkAgeMs) ? current.lastOkAgeMs + elapsedMs : null;
    const lastGood = ageMs === null ? 'No successful check yet.' : `Last good check ${formatAge(ageMs)}.`;
    const count = watch?.wallets?.length || 0;
    const watchingLabel = `Watching ${count} wallet${count === 1 ? '' : 's'}`;
    // A one-time look (sample or preview) does not promise fresh data, so only watched wallets go stale
    const isStale = Boolean(current?.monitored) && ageMs !== null && ageMs > current.staleAfterMs;
    const isHealthy = !connectionLost && ['OK', 'STALE'].includes(current?.check) && !isStale;
    const invalid = watch?.invalidSettingsKeys || 0;
    const channel = invalid > 0
      ? { tone: 'bad', text: `WATCH_PUBLIC_KEYS has ${invalid} entr${invalid === 1 ? 'y that is' : 'ies that are'} not a valid public address and not watched. Fix it in the settings.` }
      : describeWebhook(watch?.webhook);
    const base = { isWatching: false, isHealthy, notice: channel.text, noticeTone: channel.tone };

    if (connectionLost) {
      return { ...base, tone: 'bad', pill: 'NOT CONNECTED', topbar: 'LockGuard is not answering', notice: `This screen cannot reach LockGuard Desk. ${lastGood} Check that it is running.`, noticeTone: 'bad' };
    }
    if (!watch) {
      return { ...base, tone: 'neutral', pill: 'CHECKING', topbar: 'Checking status', notice: 'Checking what is being watched.', noticeTone: 'off' };
    }

    if (watch.isPreviewMode) {
      const preview = { ...base, topbar: 'Preview, no alerts', notice: 'This preview does not send alerts or keep watching your wallet. Alerts work after you install LockGuard Desk on SoloHost.', noticeTone: 'off' };
      if (current?.drain) return { ...preview, tone: 'alert', pill: `DRAIN FOUND \u00b7 ${current.drain.ratioPct.toFixed(2)}% SENT OUT` };
      return { ...preview, tone: 'neutral', pill: 'PREVIEW \u00b7 NO ALERTS' };
    }

    if (current?.drain) {
      return {
        ...base,
        isWatching: current.monitored && isHealthy,
        tone: 'alert',
        pill: `ALERT \u00b7 ${current.drain.ratioPct.toFixed(2)}% SENT OUT IN 60 MIN`,
        topbar: isHealthy ? 'Drain alert' : 'Drain alert, last check failed',
      };
    }
    if (!current || !current.monitored) {
      return {
        ...base,
        tone: 'neutral',
        pill: 'SAMPLE WALLET \u00b7 NOT WATCHED',
        topbar: count > 0 ? watchingLabel : 'No wallet watched yet',
        notice: invalid > 0 ? channel.text : 'This is a sample wallet. Enter your address to start watching it.',
        noticeTone: invalid > 0 ? 'bad' : 'off',
      };
    }
    if (current.check === 'FAILED') {
      return { ...base, tone: 'bad', pill: 'LAST CHECK FAILED', topbar: 'Last check failed', notice: `Could not read this wallet from Pi Mainnet. ${lastGood} Trying again.`, noticeTone: 'bad' };
    }
    if (isStale) {
      return { ...base, tone: 'bad', pill: 'DATA IS OLD', topbar: 'Data is old', notice: `This wallet has not been checked on time. ${lastGood}`, noticeTone: 'bad' };
    }
    if (current.check === 'PENDING') {
      return { ...base, tone: 'neutral', pill: 'FIRST CHECK RUNNING', topbar: 'First check running' };
    }
    const ratio = Number(peakRatioPct) || 0;
    return {
      ...base,
      isWatching: true,
      tone: 'safe',
      pill: `WATCHING \u00b7 ${ratio === 0 && hasOutflow ? '<0.01' : ratio.toFixed(2)}% PEAK 60-MIN OUTFLOW`,
      topbar: `${watchingLabel}, every ${watch.pollIntervalSec}s`,
    };
  }

  /** Drains on any watched wallet, so an alert shows even while another wallet is open. */
  function listDrains(watch) {
    const all = [...(watch?.wallets || [])];
    if (watch?.current && !all.some((w) => w.publicKey === watch.current.publicKey)) all.push(watch.current);
    return all.filter((w) => w.drain).map((w) => ({
      id: `${w.publicKey}:${w.drain.windowEnd}:${w.drain.outflowTotalPi}`,
      text: `${formatPi(w.drain.outflowTotalPi)} Pi (${w.drain.ratioPct.toFixed(2)}% of the balance) was sent out of ${shortKey(w.publicKey)} within 60 minutes, up to ${formatUtc(w.drain.windowEnd)}.`,
    }));
  }

  /**
   * The word next to the readiness score. "Ready" is allowed in one case only: the wallet on the
   * screen is being watched, its last check worked, and no watched wallet has a drain.
   */
  function describeReadiness(watch, view, isSample = false) {
    if (isSample) return { tone: 'neutral', text: 'Sample alert' };
    if (listDrains(watch).length > 0) return { tone: 'alert', text: 'Drain alert' };
    if (view.tone === 'bad') return { tone: 'bad', text: 'Check failed' };
    if (view.isWatching) return { tone: 'safe', text: 'Ready' };
    if (watch?.isPreviewMode) return { tone: 'neutral', text: 'Preview' };
    if (!watch || watch.current?.check === 'PENDING') return { tone: 'neutral', text: 'Checking' };
    return { tone: 'neutral', text: 'Not watching' };
  }

  global.LockGuardStatus = { describeWatch, describeReadiness, listDrains, formatAge };
})(globalThis);
