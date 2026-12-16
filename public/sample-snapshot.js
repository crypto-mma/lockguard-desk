// Verified Pi Mainnet Horizon snapshot for instant zero-empty-state first paint.
// Captured from https://api.mainnet.minepi.com on 2026-12-16T05:44:12.009Z for
// the public sample watch key GBKIF7...CGNG (ledger #30293307). Dynamically
// re-evaluates countdown offsets against wall-clock time while live Horizon
// refresh runs in the background.

(function (global) {
  const SAMPLE_KEY = 'GBKIF7SEHC5H2GQ4I3HMAN3L4X3WJA6ONPTSM3LXFQWDWWQTCFKNCGNG';
  const EXPLORER_BASE = 'https://blockexplorer.minepi.com/mainnet';
  const SNAPSHOT_CAPTURED_AT = '2026-12-16T05:44:12.009Z';

  // Verified measurements from bench/soak-24h.json (86,400s live Mainnet soak)
  // and bench/results.json (10k-receipt verify-chain benchmark).
  const VERIFIED_TELEMETRY = {
    soakChainVerifyMs: 0.46,
    soakHorizonP50Ms: 472,
    soakHorizonP95Ms: 624,
    soakPollsSuccess: 1385,
    soakPollsTotal: 1387,
    soakSuccessRatePct: 99.86,
    soakHttp429Count: 0,
    soakLedgersSpan: 17268,
    verifyChain10kMs: 106.31,
    soakHourlyP50Ms: [689, 504, 488, 484, 480, 477, 475, 475, 475, 475, 474, 472, 472, 472, 471, 470, 470, 470, 470, 470, 471, 471, 472, 472, 472],
  };

  const RAW_CLAIMABLES = [
    {
      id: '00000000fbf1a47a6cbd61a15b3cdfc5df24bdbf57ecb4cd2ea46eef7cb25799f022855e',
      amount: 10,
      asset: 'Pi',
      predicateKind: 'unconditional',
      unlockAtIso: null,
      unlockAtEpoch: null,
    },
    {
      id: '00000000b1e98ea5359f2c63e53bf864a966509ba4995324112174ca9c2135c0839d3e0f',
      amount: 60,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-09T11:23:08.000Z',
      unlockAtEpoch: 1796815388,
    },
    {
      id: '00000000c8942dcbd86322c165de6878967f903cb64ba21c404ae98b5adb836b94ab3bc7',
      amount: 90,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-13T18:26:16.000Z',
      unlockAtEpoch: 1797186376,
    },
    {
      id: '000000004834f258f659fd1d41ca440d656130ed503ce379fde21f1452bf0780b75dc345',
      amount: 98.55,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-18T08:17:29.000Z',
      unlockAtEpoch: 1797581849,
    },
    {
      id: '00000000d50a949319de6ca76af803dc2936b439cc390bb8c046d1e76795764d2fecb3ba',
      amount: 254.151,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-18T08:26:16.000Z',
      unlockAtEpoch: 1797582376,
    },
    {
      id: '000000007d34f5739788a7fe60a32fa37921ded1a04e4e59a9d428a4e350192c60f3abde',
      amount: 198.953337,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-22T16:54:04.000Z',
      unlockAtEpoch: 1797958444,
    },
    {
      id: '00000000aef14e59dc71ef92a9f59ff8a3868c9cfc9a0e891588b53b6e47c47c2cf1540e',
      amount: 27.719,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-22T16:54:39.000Z',
      unlockAtEpoch: 1797958479,
    },
    {
      id: '00000000de5e05aabe6031ed1accfa76f63f540bd2ef8c37bff720f2e4055686764e1585',
      amount: 149.86,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-22T16:55:54.000Z',
      unlockAtEpoch: 1797958554,
    },
    {
      id: '0000000086afe1bf66f46c4746df63651659bd43dd8439948e215d88047803afeab6d8eb',
      amount: 160.60872,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-24T16:42:09.000Z',
      unlockAtEpoch: 1798130529,
    },
    {
      id: '00000000bf395f2ae32efe0801b4f7c11e7e5aef644bc4ae1ad3cfb437198bad294664d7',
      amount: 7.3059001,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2026-12-27T13:43:54.000Z',
      unlockAtEpoch: 1798379034,
    },
    {
      id: '0000000054ff7e0ebd068ed531933c517a36def0af5ea9acfe2ad7df96976449ddb61bdc',
      amount: 70.2531008,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2027-04-27T10:28:51.000Z',
      unlockAtEpoch: 1808821731,
    },
    {
      id: '00000000df2fb0d721ac0b9f74a1ee460f8f46d975a801b2e88dda88af963461d7394651',
      amount: 70.1651216,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2027-12-09T23:05:06.000Z',
      unlockAtEpoch: 1828393506,
    },
    {
      id: '00000000b12997530929e4b472fefe46ba167c60f566bb733fb3f1e69ec7a6d428f34a0b',
      amount: 695.0430326,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2029-03-06T11:22:18.000Z',
      unlockAtEpoch: 1867490538,
    },
    {
      id: '00000000dd26d5bca4008be9f5c220839cce2a4a3605facab24582fc0ed16258909e607f',
      amount: 88.3524959,
      asset: 'Pi',
      predicateKind: 'not.abs_before',
      unlockAtIso: '2029-11-28T10:14:00.000Z',
      unlockAtEpoch: 1890555240,
    },
  ];

  const RAW_OUTGOING = [
    {
      id: '98603747512426497',
      type: 'payment',
      createdAt: '2025-09-29T20:53:53Z',
      from: SAMPLE_KEY,
      to: 'GAVI35NSBRQJVWTPZXAXHWX7ZTPPOLSUZLNDDETDYOAYYSUQ45RBST35',
      amount: 0.0029113,
      asset: 'Pi',
      direction: 'OUT',
      transactionHash: '7a3d4e9a44c1272f1389ed899d548ceb8d552fb183c7f12212528d09cd4aaecf',
      explorerUrl: `${EXPLORER_BASE}/tx/7a3d4e9a44c1272f1389ed899d548ceb8d552fb183c7f12212528d09cd4aaecf`,
    },
    {
      id: '98603408210006017',
      type: 'payment',
      createdAt: '2025-09-29T20:46:58Z',
      from: SAMPLE_KEY,
      to: 'GAVI35NSBRQJVWTPZXAXHWX7ZTPPOLSUZLNDDETDYOAYYSUQ45RBST35',
      amount: 0.0172155,
      asset: 'Pi',
      direction: 'OUT',
      transactionHash: 'f129d6c77e0c90f5a4737108dd346d3b437f945f41ae847f33c22c10de9b9418',
      explorerUrl: `${EXPLORER_BASE}/tx/f129d6c77e0c90f5a4737108dd346d3b437f945f41ae847f33c22c10de9b9418`,
    },
    {
      id: '98603339490529281',
      type: 'payment',
      createdAt: '2025-09-29T20:45:34Z',
      from: SAMPLE_KEY,
      to: 'GAVI35NSBRQJVWTPZXAXHWX7ZTPPOLSUZLNDDETDYOAYYSUQ45RBST35',
      amount: 0.0071731,
      asset: 'Pi',
      direction: 'OUT',
      transactionHash: 'd1f4d4c642e6efd0a1905d2eb0e57fb832079c059a1e814ce00fd27bb089870e',
      explorerUrl: `${EXPLORER_BASE}/tx/d1f4d4c642e6efd0a1905d2eb0e57fb832079c059a1e814ce00fd27bb089870e`,
    },
    {
      id: '98603176281780225',
      type: 'payment',
      createdAt: '2025-09-29T20:42:11Z',
      from: SAMPLE_KEY,
      to: 'GAVI35NSBRQJVWTPZXAXHWX7ZTPPOLSUZLNDDETDYOAYYSUQ45RBST35',
      amount: 0.00746,
      asset: 'Pi',
      direction: 'OUT',
      transactionHash: '53b25e2837d2a7cbe99929a8cd519d2525b1967887858bf67af20e533df5ab42',
      explorerUrl: `${EXPLORER_BASE}/tx/53b25e2837d2a7cbe99929a8cd519d2525b1967887858bf67af20e533df5ab42`,
    },
    {
      id: '98603107562299393',
      type: 'payment',
      createdAt: '2025-09-29T20:40:47Z',
      from: SAMPLE_KEY,
      to: 'GAVI35NSBRQJVWTPZXAXHWX7ZTPPOLSUZLNDDETDYOAYYSUQ45RBST35',
      amount: 0.0086077,
      asset: 'Pi',
      direction: 'OUT',
      transactionHash: '2b449ae132c63095c941930e73125402db1aa590c8e8de9bc0e2ff1517ae621b',
      explorerUrl: `${EXPLORER_BASE}/tx/2b449ae132c63095c941930e73125402db1aa590c8e8de9bc0e2ff1517ae621b`,
    },
    {
      id: '98603038842818561',
      type: 'payment',
      createdAt: '2025-09-29T20:39:23Z',
      from: SAMPLE_KEY,
      to: 'GAVI35NSBRQJVWTPZXAXHWX7ZTPPOLSUZLNDDETDYOAYYSUQ45RBST35',
      amount: 0.0086077,
      asset: 'Pi',
      direction: 'OUT',
      transactionHash: 'ae59947b3b20bf47bca422eec78ce12a2dcd06e162227d2abcefa010ff292739',
      explorerUrl: `${EXPLORER_BASE}/tx/ae59947b3b20bf47bca422eec78ce12a2dcd06e162227d2abcefa010ff292739`,
    },
    {
      id: '98602978713288705',
      type: 'payment',
      createdAt: '2025-09-29T20:38:08Z',
      from: SAMPLE_KEY,
      to: 'GAVI35NSBRQJVWTPZXAXHWX7ZTPPOLSUZLNDDETDYOAYYSUQ45RBST35',
      amount: 0.0034431,
      asset: 'Pi',
      direction: 'OUT',
      transactionHash: '9cdf1e97d6e5b30459a0226d69696d70045d9da8c63145f3ac0979a909747b2d',
      explorerUrl: `${EXPLORER_BASE}/tx/9cdf1e97d6e5b30459a0226d69696d70045d9da8c63145f3ac0979a909747b2d`,
    },
  ];

  function buildVerifiedSampleState(nowMs) {
    const nowEpoch = Math.floor((nowMs || Date.now()) / 1000);
    const claimableBalances = RAW_CLAIMABLES.map((cb) => {
      if (cb.unlockAtEpoch === null) {
        return {
          ...cb,
          state: 'CLAIMABLE_NOW',
          expiresAtIso: null,
          secondsUntilUnlock: 0,
        };
      }
      const rem = cb.unlockAtEpoch - nowEpoch;
      if (rem <= 0) {
        return {
          ...cb,
          state: 'CLAIMABLE_NOW',
          expiresAtIso: null,
          secondsUntilUnlock: 0,
        };
      }
      return {
        ...cb,
        state: 'LOCKED',
        expiresAtIso: null,
        secondsUntilUnlock: rem,
      };
    });

    const lockedOnly = claimableBalances
      .filter((c) => c.state === 'LOCKED' && typeof c.secondsUntilUnlock === 'number')
      .sort((a, b) => a.secondsUntilUnlock - b.secondsUntilUnlock);

    const nextUnlock = lockedOnly[0] || null;
    const claimableTotal = claimableBalances.reduce((acc, c) => acc + c.amount, 0);

    return {
      isVerifiedPreload: true,
      mode: 'LIVE_MAINNET',
      runtime: {
        previewMode: 'read-only-stateless',
        isPreviewMode: true,
        pollIntervalSec: 30,
        lockupWarnHours: 24,
        sweeperThresholdPct: 85,
        sweeperWindowMinutes: 60,
        webhookConfigured: false,
        nodeProbeEnabled: true,
        samplePublicKey: SAMPLE_KEY,
        explorerBase: EXPLORER_BASE,
        persistence: '0 bytes on disk (stateless in-memory)',
      },
      horizon: {
        status: 'OK',
        lastCheckedAt: SNAPSHOT_CAPTURED_AT,
        lastLatencyMs: 921,
        latestLedger: 30293307,
        degraded: false,
      },
      snapshot: {
        sourceMode: 'LIVE_MAINNET',
        publicKey: SAMPLE_KEY,
        fetchedAt: SNAPSHOT_CAPTURED_AT,
        isCachedSnapshot: true,
        latencyMs: 945,
        availableBalance: 1141.525654,
        claimableTotal,
        claimableBalances,
        nextUnlock,
        payments: RAW_OUTGOING,
        explorerAccountUrl: `${EXPLORER_BASE}/account/${SAMPLE_KEY}`,
      },
      sweeper: {
        status: 'PROTECTED',
        anomalyCount: 0,
        maxOutflowRatioPct: 0,
        peakWindow: {
          windowStart: '2025-09-29T20:38:08.000Z',
          windowEnd: '2025-09-29T20:53:53.000Z',
          outflowTotalPi: 0.0554184,
          preBalancePi: 1141.5810724,
          ratioPct: 0,
          paymentIds: RAW_OUTGOING.map((p) => p.id),
          txCount: 7,
          recipients: ['GAVI35NSBRQJVWTPZXAXHWX7ZTPPOLSUZLNDDETDYOAYYSUQ45RBST35'],
        },
        events: [],
      },
      nodeProbe: {
        status: 'READY_SSRF_GUARDED',
        reachable: null,
        host: '',
        port: 31400,
        latencyMs: null,
        checkedAt: null,
        message: 'Enter a public Node Host :31400 below to probe (RFC1918/loopback/IPv6 private ranges blocked).',
      },
      verification: {
        ok: true,
        count: 0,
        message: 'Syncing chain...',
      },
      receipts: [],
      counts: {
        liveReceipts: 0,
        replayReceipts: 0,
        serverBlockedSecrets: 0,
      },
    };
  }

  global.LockGuardSampleSnapshot = {
    SAMPLE_KEY,
    SNAPSHOT_CAPTURED_AT,
    VERIFIED_TELEMETRY,
    buildVerifiedSampleState,
  };
})(window);
