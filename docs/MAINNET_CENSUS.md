# Live Pi Mainnet Public Key Census

Directly measured empirical audit of real, active Pi Mainnet public keys using LockGuard Desk's production predicate parser ([`src/core/predicate.js`](../src/core/predicate.js)) and 60-minute sliding-window sweeper rule ([`src/core/rules.js`](../src/core/rules.js)).

## Snapshot Metadata

| Field | Measured Value |
| --- | --- |
| Source Mode | `LIVE_MAINNET` (public `G...` keys only, zero secrets) |
| Measured At (UTC) | `2026-12-11T08:17:07.516Z` |
| Horizon Endpoint | `https://api.mainnet.minepi.com` |
| Latest Observed Ledger | `30208770` |
| Horizon Rate Limit Header | `x-ratelimit-limit: 101` req/min |
| Sample Size (`n`) | `45` distinct active Mainnet accounts (`40` with claimable balances, `24` with 7-day outgoing payments) |
| Discovery Pool | `187` keys from `/payments?limit=200&order=desc`, `140` keys from `/claimable_balances?limit=200&order=desc` |
| Pacing & Retries | `142` Horizon requests at `850 ms` pacing (`140.58 s` elapsed), `0` HTTP 429 retries, `0` HTTP 5xx retries, `1` skipped 404, `1` skipped 10s payment timeout |
| Raw Machine-Readable Output | [`bench/mainnet-census.json`](../bench/mainnet-census.json) |
| Reproduction Command | `make census` (or `npm run census`) |

---

## 1. Claimable Lockup Predicate Distribution

All `83` claimable balances observed across the `45` sampled accounts (`40` accounts holding at least one claimable balance) were evaluated with `parseClaimableBalanceForAccount()`.

### Parse Completeness & State Breakdown

| State | Count | Share |
| --- | ---: | ---: |
| `LOCKED` | `81` | `97.59%` |
| `CLAIMABLE_NOW` | `2` | `2.41%` |
| `EXPIRED` | `0` | `0.00%` |
| `UNCLAIMABLE` | `0` | `0.00%` |
| `UNKNOWN` | `0` | `0.00%` |
| **Total Inspected** | **`83`** | **`100.00%` parse completeness** |

### Predicate Structure Distribution

| Predicate Structure (`predicateKind`) | Count | Share |
| --- | ---: | ---: |
| `not.abs_before` | `82` | `98.80%` |
| `unconditional` | `1` | `1.20%` |
| **Total** | **`83`** | **`100.00%`** |

### Unlock Time Horizon Buckets (`81` `LOCKED` Balances)

| Time Until Unlock | Count | Share of `LOCKED` |
| --- | ---: | ---: |
| `<=24h` | `1` | `1.23%` |
| `1-7d` | `2` | `2.47%` |
| `7-30d` | `21` | `25.93%` |
| `30-365d` | `38` | `46.91%` |
| `>365d` | `19` | `23.46%` |
| **Total `LOCKED`** | **`81`** | **`100.00%`** |

Key observation: `98.80%` of inspected live Pi Mainnet claimable balances use the `not.abs_before` time-lock predicate, and `100%` (`83 / 83`) parsed cleanly without falling back to `UNKNOWN`.

---

## 2. 60-Minute Sliding-Window Sweeper Rule Audit

All outgoing payments observed within the trailing 7-day window across the `45` sampled accounts were evaluated with `evaluateSweeperRule()` (`windowMinutes: 60`, `sweeperThresholdPct: 85%`, `allowedRecipients: []`).

### Alert Volume vs Naive Baseline

| Metric | Measured Result |
| --- | ---: |
| Sampled Accounts (`n`) | `45` |
| Accounts with >=1 Outgoing Payment (7d) | `24` |
| Total Outgoing Payments (7d) | `618` |
| Naive Baseline Alerts ("alert on every outgoing payment") | `618` (`100.00%` of outgoing txs) |
| LockGuard Desk Sweeper Rule Alerts (`>=85%` in 60m, empty allowlist) | `20` (`3.24%` of outgoing txs) |
| **Measured Alert Noise Reduction** | **`96.76%`** |

### Max Observed 60-Minute Outflow Ratio Distribution (All `45` Accounts)

| Peak 60m Outflow Ratio Bucket | Accounts | Share (`n=45`) |
| --- | ---: | ---: |
| `0%` (no 7d outgoing payments) | `21` | `46.67%` |
| `0-25%` | `3` | `6.67%` |
| `25-50%` | `0` | `0.00%` |
| `50-85%` | `1` | `2.22%` |
| `>=85%` (triggers alert when `ALLOWED_RECIPIENTS` is empty) | `20` | `44.44%` |

Across the `24` accounts with outgoing 7-day payments, the measured peak 60-minute outflow ratio percentiles were: `min = 0.01%`, `p50 = 89.62%`, `p95 = 89.64%`, `max = 89.89%`.

Operational takeaway: On live Pi Mainnet, active sender accounts frequently transfer ~89% of their liquid balance in a single burst (leaving only a small reserve above the base account minimum). When `ALLOWED_RECIPIENTS` is left empty, the 60-minute sliding-window rule still cuts alert volume by `96.76%` compared to alerting on every outgoing transaction (`618 -> 20`). Configuring `ALLOWED_RECIPIENTS` with an operator's own cold wallet or exchange deposit addresses further suppresses self-transfer bursts while preserving immediate detection on unauthorized sweeps.

---

## Honest Methodology & Limitations

1. **No ground-truth compromise labels:** This census is a point-in-time read-only sample of public Pi Mainnet Horizon accounts (`G...` keys only). Public blockchain data does not label whether an observed `>=85%` outflow was a legitimate user consolidation/exchange transfer or an unauthorized sweeper bot drain. Accordingly, this report measures predicate parse completeness (`100%`) and alert noise reduction versus a naive every-outgoing-payment baseline (`96.76%`), without claiming unverified attack ground truth.
2. **Per-account page bounds:** Each account query fetches up to `50` claimable balances and `50` most recent payments to stay well within Horizon's `x-ratelimit-limit: 101` req/min budget (`0` HTTP 429 retries across `142` requests). One very large account timed out on `/payments` after `10s` and was skipped transparently (`sampling.skippedErrors: 1`).
3. **Deterministic attack detection proof:** Sweeper detection sensitivity (`>=85%` bursts, including historical bursts followed hours later by benign small transfers) is verified deterministically in [`test/rules.test.js`](../test/rules.test.js) and the isolated `SIMULATED REPLAY` harness.
