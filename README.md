# LockGuard Desk

**Zero-secret Pi Mainnet lockup countdown, sweeper outflow guard, Node `:31400` reachability monitor, and tamper-evident SHA-256 receipt watchtower built for Pi Desktop SoloHost and stateless read-only web preview.**

### Live Read-Only HTTPS Preview: [https://lockguard-desk-preview.onrender.com](https://lockguard-desk-preview.onrender.com)

No install, no login, no passphrase. The preview opens immediately with a live, verified **Sample Mainnet Watch** already active (instant first paint from a timestamped Pi Mainnet snapshot, refreshed seamlessly against live `api.mainnet.minepi.com` Horizon in the background). Each visitor gets a stateless, isolated in-memory session (`0 bytes` written to disk). The free Render instance is kept warm automatically by [`.github/workflows/keepalive-preview.yml`](.github/workflows/keepalive-preview.yml) (5-minute `/healthz` heartbeat via `*/5 * * * *`).

### Official Demo Video: [https://youtu.be/9qWYzfMFl2o](https://youtu.be/9qWYzfMFl2o)

2:24 1080p demo with English narration, calm BGM, and captions.

![LockGuard Desk Logo](assets/logo-1024.png)

## Why I Built This

Running a Pi Node and watching Mainnet lockup expirations usually meant refreshing Pi BlockExplorer by hand, worrying about silent `:31400` port outages, and hoping no sweeper script drained an unlocked balance before I noticed. Most wallet monitoring scripts either demand secrets or rely on opaque hosted dashboards that ask users to trust a third-party server. As a solo builder (`crypto-mma`), I built LockGuard Desk so any Pioneer can watch public `G...` addresses and Node `:31400` uptime locally inside Pi Desktop SoloHost with zero npm dependencies, zero passphrases ever leaving the browser, and a verifiable SHA-256 SQLite audit chain.

## First 60 Seconds Verification Flow (Zero Install)

1. Open [https://lockguard-desk-preview.onrender.com](https://lockguard-desk-preview.onrender.com) (zero login, zero passphrase, stateless per-visitor isolated session). The **Rescue Desk** opens with a one-sentence headline ("For Pi holders: see when your locked Pi unlocks and get an alert if your wallet is drained fast.") above a live watched Pi Mainnet wallet (`GBKIF7...CGNG`) inside the high-contrast Obsidian Unlock stage showing the 1-line live lockup countdown, Rescue Timeline (`D-7 -> D-3 -> D-1 -> T-0`), live Horizon telemetry sparkline (`bench/soak-24h.json` + live RTT), circular **Sweeper Defense Readiness** ring (`4/5 Ready`), and **Tracked Claimable Balances** table with filter pills (`All 14 / Priority / Upcoming / Claimable`).
2. Click **Arm Unlock Rescue** (or the **D-7 Checklist** tab) to toggle interactive pre-unlock checks (live-updating the circular Readiness ring from `4/5` to `5/5 Ready`), watch any 56-character `G...` public key, test the 0-byte local seed blocker, and inspect all tracked claimable balances.
3. Open **Sweeper Risk Lab** and click **Run Fault Replay** to trigger an isolated 6-scenario fault simulation (`90.93%` rapid outflow alert crossing the `85%` threshold + `T-18h` lockup warning), click **Verify in browser** (WebCrypto `SHA-256` -> `Match`, 0 network calls), then click **Test 1-Byte Tamper** to catch `CHAIN TAMPERED` and confirm `Mismatch` locally in-browser.
4. In **Sweeper Risk Lab**, test the **Zero-Secret Local Key Guard** (`0 bytes sent`) and optional **Pi Node `:31400` Probe** (SSRF-guarded against RFC1918/loopback/IPv6 private ranges in preview mode).

## Quick Start (Under 1 Minute)

### Option A: Local Node.js 22 (Zero npm install required)
```bash
git clone https://github.com/crypto-mma/lockguard-desk.git
cd lockguard-desk
npm start
# Open http://127.0.0.1:8080
```

First 60-second walkthrough once open:
1. Click **Sample Mainnet Watch** to query live Pi Mainnet Horizon (`https://api.mainnet.minepi.com`) for a verified active public key (`GBKIF7SEHC5H2GQ4I3HMAN3L4X3WJA6ONPTSM3LXFQWDWWQTCFKNCGNG`) and seal `LIVE MAINNET` SHA-256 receipts.
2. Paste any 24-word seed phrase or `S...` secret key into either the Public Key box or the Node Host box to verify the browser wipes it immediately (`BLOCKED LOCALLY: 0 bytes sent`, 0 HTTP requests).
3. Click **Run Fault Replay** to execute the isolated 6-scenario `SIMULATED REPLAY` harness (lockup warning, `>=85%` sweeper outflow, Node `:31400` DOWN -> RECOVERED downtime receipt, Horizon 429 `DEGRADED(Horizon)` guard), then click **Test 1-Byte Tamper** to catch `CHAIN TAMPERED @ seq #N`.

### Option B: Local Docker Compose & Multi-Arch Build (`linux/amd64` + `linux/arm64`)
```bash
# Local single-node compose
docker compose -f docker-compose.dev.yml up --build
# Open http://127.0.0.1:8080

# Local multi-arch build verification (compiles both linux/amd64 and linux/arm64 without pushing)
make docker-buildx-local

# Push-ready multi-arch manifest release under crypto-mma (requires docker-container builder)
docker buildx create --name lockguard-multiarch --use
docker buildx build --platform linux/amd64,linux/arm64 -t ghcr.io/crypto-mma/lockguard-desk:v1.3.0 --push .
```

### Option C: Pi Desktop SoloHost Package (`solohost/`)
Paste [`solohost/docker-compose.yml`](solohost/docker-compose.yml) and [`solohost/config_options.yml`](solohost/config_options.yml) into Pi Desktop SoloHost. Both files pass the official `pi-node/solohost` validator script (`https://github.com/pi-node/solohost`, `skills/solohost-package/scripts/validate_api.py`):

```text
$ python3 skills/solohost-package/scripts/validate_api.py solohost
SoloHost validation (authoritative) via https://solohost-nohcqud24xwnsmna.staging.piappengine.com/api/apps/validate

  [OK]   solohost

Result: OK

$ python3 skills/solohost-package/scripts/validate_api.py --preview-env solohost
Wrote solohost/.env (delete it after the local run)
```

---

## Architecture

```mermaid
flowchart LR
  UI["Browser SPA (Stitch Tokens, Zero CDN)"]
  Guard["Client Zero-Secret Guard (Base32 + CRC16, 0-byte seed block on all inputs)"]
  Server["Node 22 HTTP Server :8080 (Dual-Mode CSP + Per-Visitor Preview Sessions)"]
  Horizon["Pi Mainnet Horizon API (api.mainnet.minepi.com)"]
  Probe["TCP :31400 Probe (128-bit IPv6/IPv4 SSRF Guard in Preview / NAT toggle in SoloHost)"]
  Rules["Rule Engine (Lockup D-7/D-1/H-1, 60m Sliding-Window Sweeper >=85%, Node Downtime)"]
  LiveDB["LIVE_MAINNET SQLite Ledger (/data/lockguard.db, SHA-256 chain)"]
  ReplayDB["SIMULATED_REPLAY Isolated In-Memory SQLite Ledger"]
  Webhook["Optional Webhook (Discord/Slack/JSON)"]

  UI --> Guard
  Guard -->|Valid G... Public Key Only| Server
  Server --> Horizon
  Server --> Probe
  Horizon --> Rules
  Probe --> Rules
  Rules -->|LIVE MAINNET| LiveDB
  Rules -->|SIMULATED REPLAY| ReplayDB
  LiveDB -->|WARN / ALERT| Webhook
```

---

## How Pi Mainnet & SoloHost Are Used

- **Live Pi Mainnet Horizon Integration ([`src/core/horizon.js`](src/core/horizon.js#L1-L219), [`src/core/predicate.js`](src/core/predicate.js#L1-L268)):**
  - Queries `GET /accounts/{id}`, `GET /claimable_balances?claimant={id}`, and `GET /accounts/{id}/payments?limit=50&order=desc` on `https://api.mainnet.minepi.com`.
  - Recursively evaluates Horizon claimable balance predicates (`unconditional`, `not.abs_before` / `abs_before_epoch`, `abs_before`, `and`, `or`, `rel_before`) and safely tags unsupported/ambiguous predicates as `UNKNOWN` rather than guessing unlock times.
  - Enforces a polling interval floor (`POLL_INTERVAL_SEC >= 10` in [`src/config.js`](src/config.js#L46-L47)) within Horizon's observed `x-ratelimit-limit: 101` budget, and transitions explicitly to `DEGRADED(Horizon)` with exponential backoff on HTTP 429/5xx/timeouts (never showing false green).
- **Zero-Secret Key & Seed Guard ([`src/core/guard.js`](src/core/guard.js#L1-L228), [`public/guard-client.js`](public/guard-client.js#L1-L163)):**
  - Validates 56-character Stellar/Pi StrKey `G...` public keys via RFC 4648 Base32 decoding and CRC16-XMODEM checksum verification.
  - Rejects `S...` Ed25519 secret seeds, 12/24-word mnemonic passphrases, and 64-hex raw private keys client-side on both Public Key and Node Host inputs before any `fetch()` call (`0 bytes sent`), and again server-side as defense in depth.
- **Sweeper Outflow, Lockup Warning & Node `:31400` Rules ([`src/core/rules.js`](src/core/rules.js#L1-L350), [`src/core/probe.js`](src/core/probe.js#L1-L468)):**
  - Tracks D-7 / D-1 / H-1 and configurable `LOCKUP_WARN_HOURS` unlock windows.
  - Scans a chronological 60-minute sliding window across all outgoing payments to flag peak rapid outflows `>= SWEEPER_THRESHOLD_PCT` (default `85%`) sent outside `ALLOWED_RECIPIENTS`, even when followed hours later by routine payments.
  - Probes Pi Node TCP `:31400` with full IPv4 + canonical 128-bit IPv6 SSRF defense (blocking loopback, RFC1918, link-local, CGNAT, ULA, NAT64, IPv4-mapped/compatible/translated private, Teredo, 6to4 private, multicast, and private A/AAAA DNS records with direct validated-IP connect) in preview mode, and optional probe disable (`NODE_PROBE_ENABLED=false`) for non-hairpin NAT routers in SoloHost local mode.
- **Per-Visitor Preview Isolation, Hardened Rate Limit & Dual-Mode CSP ([`src/server.js`](src/server.js#L36-L60), [`src/server.js`](src/server.js#L124-L141), [`src/server.js`](src/server.js#L169-L240)):**
  - In `PREVIEW_MODE=read-only-stateless`, each visitor receives an isolated in-memory `LockGuardEngine` keyed by an opaque `HttpOnly; SameSite=Lax` cookie (`lg_preview_sid`) inside a bounded LRU + 30-minute TTL store (`0 bytes` to disk, zero cross-visitor state leakage), strict `frame-ancestors 'self'` CSP, and `TRUST_PROXY=false` default (ignores spoofed `X-Forwarded-For`).
  - In `PREVIEW_MODE=solohost`, uses the single persistent SQLite volume (`/data/lockguard.db`) and omits restrictive `frame-ancestors` / `X-Frame-Options` headers so Pi Desktop Electron embeds cleanly.
- **Tamper-Evident SHA-256 Receipt Ledger ([`src/core/ledger.js`](src/core/ledger.js#L1-L412), [`src/cli/verify-chain.js`](src/cli/verify-chain.js#L1-L31)):**
  - Chains every receipt with `curr_hash = SHA-256(prev_hash || canonical_payload_json)` on Node 22 built-in `node:sqlite`, enforcing `MAX_RECEIPTS` rotation while keeping chain continuity intact.
  - Exposes `npm run verify-chain`, `GET /api/ledger/verify`, `GET /api/ledger/export?format=csv|json`, and isolated `POST /api/replay/tamper`.
- **Webhook Alert Payload Preview API ([`src/core/webhook.js`](src/core/webhook.js#L1-L239), [`src/server.js`](src/server.js#L416-L426)):**
  - Exposes `GET /api/webhook/preview` and `POST /api/webhook/preview` (`?source=live|replay&seq=N` or JSON body `{ "source": "live" | "replay", "seq": 1 }`) to inspect ready-to-send Discord embed and Telegram HTML alert payloads for any session receipt without ever exposing `WEBHOOK_URL` or secret material.
  - Every preview payload includes the explicit mode badge (`LIVE MAINNET` or `SIMULATED REPLAY`), receipt `seq`, `eventType`, `severity`, `summary`, `createdAt`, full SHA-256 `currHash` and `prevHash`, direct Pi BlockExplorer link (when present), and the zero-secret notice (`Zero-Secret: 0 bytes of seed/passphrase/secret material`).
- **Official SoloHost Package Contract & 5-Minute Preview Keepalive ([`solohost/docker-compose.yml`](solohost/docker-compose.yml#L1-L31), [`solohost/config_options.yml`](solohost/config_options.yml#L1-L99), [`.github/workflows/keepalive-preview.yml`](.github/workflows/keepalive-preview.yml)):**
  - Single primary UI service labeled `pi.ui.primary: "true"`, single loopback port `"127.0.0.1:${PORT:-18420}:8080"`, pinned image `ghcr.io/crypto-mma/lockguard-desk:v1.3.0`, Docker named volume `lockguard_data:/data`, explicit `healthcheck`, `preserve_if_blank: true` on `WEBHOOK_URL`, and zero forbidden validator keys.
  - Includes a zero-secret GitHub Actions keepalive workflow ([`.github/workflows/keepalive-preview.yml`](.github/workflows/keepalive-preview.yml)) polling `/healthz` every 5 minutes (`*/5 * * * *`) to prevent Render free-tier cold starts.

---

## Official Judgment Criteria Evidence

| Official Judgment Criteria (`https://minepi.com/pi-next/`) | LockGuard Desk Evidence |
| --- | --- |
| Alignment with the Mainnet Listing Guidelines *(SoloHost apps must meet the same standards of quality, functionality, and utility as Pi apps, but are subject to different listing requirements on SoloHost.)* | Official `validate_api.py solohost` returns `Result: OK` and `--preview-env` passes with 0 errors ([`solohost/docker-compose.yml`](solohost/docker-compose.yml), [`solohost/config_options.yml`](solohost/config_options.yml)). No `pi` prefix, independent consumer fintech vault visual identity, 1024x1024 logo ([`assets/logo-1024.png`](assets/logo-1024.png)), 3 desktop screenshots, [`LICENSE`](LICENSE), [`PRIVACY.md`](PRIVACY.md) + `/privacy`, [`TERMS.md`](TERMS.md) + `/terms`. |
| Pi utility and alignment with overall community and ecosystem needs | Directly addresses Pi Node `:31400` uptime monitoring and Mainnet lockup-expiry / sweeper-outflow vigilance without ever touching user passphrases (`G...` Base32 + CRC16-XMODEM validation, recursive `claimable_balances` parser, chronological 60-minute sliding-window `ALLOWED_RECIPIENTS` 85% outflow guard). |
| Technical completeness and innovation | Single zero-dependency Node 22 engine running both SoloHost local daemon and per-visitor isolated stateless preview; instant verified-snapshot first paint with live Horizon refresh; client + server 0-byte secret guard on all inputs; full 128-bit IPv6/IPv4 SSRF defense and non-spoofable per-IP rate limiting; strict `LIVE MAINNET` vs `SIMULATED REPLAY` ledger isolation; Discord/Telegram `/api/webhook/preview` API; multi-arch `linux/amd64` + `linux/arm64` Docker build; reproducible `make bench` and `make census` harnesses ([`bench/bench.mjs`](bench/bench.mjs), [`scripts/census-mainnet.mjs`](scripts/census-mainnet.mjs)) and 33 passing automated tests ([`test/`](test/)). |
| UI/UX, accessibility, and ease of navigation | Zero-CDN consumer fintech vault UI ([`public/styles.css`](public/styles.css), [`public/index.html`](public/index.html)) with zero empty initial states: **Rescue Desk** opens immediately on a live watched Pi Mainnet wallet with a dominant Lockup Countdown & Rescue Timeline hero, circular Sweeper Defense Readiness gauge, verified Watchtower Response Telemetry bars (`bench/soak-24h.json` + live RTT), and Tracked Mainnet Lockup Claims table; **D-7 Checklist** pairs interactive readiness toggles with full wallet lookup and all 14 claimable balances; **Sweeper Risk Lab** provides 60-minute SVG outflow charting, Discord/Telegram/JSON Alert Preview with zero-network WebCrypto `Verify in browser`, 1-click CSV/JSON receipt export, 0-byte seed block proof, and SSRF-guarded Node `:31400` probe; 0px-overflow 390px mobile navigation with all 3 tabs visible. |
| Long-term utility on the Pi Mainnet blockchain | Continuous 24/7 watchtower for multiple `WATCH_PUBLIC_KEYS` with rate-limit-safe polling (`POLL_INTERVAL_SEC >= 10`), bounded SQLite receipt rotation (`MAX_RECEIPTS`), and SoloHost Docker named volume persistence suited for ongoing local Pi Desktop operation. |
| Uniqueness and distinctive use cases | Combines Pi Mainnet `claimable_balances` lockup tracking, sliding-window rapid sweeper outflow heuristics, Pi Node `:31400` downtime-duration receipts, browser-level 0-byte seed blocking, and a verifiable SHA-256 SQLite audit chain in one lightweight 164 MB self-hosted container. |

---

## Measured Benchmark Results (`make bench`)

Full reproducible JSON output is recorded in [`bench/results.json`](bench/results.json) (see [`bench/README.md`](bench/README.md) and [`bench/baseline.md`](bench/baseline.md) for baselines and methodology). Set `SOLOHOST_VALIDATOR_PATH=/path/to/validate_api.py` when running `make bench` to include live official API validation alongside the built-in contract linter. All values below are directly measured on Node.js `v22.23.5` (`darwin-arm64`) with `poll_interval_sec: 10`:

| Metric | Measured Result | Baseline / Reference |
| --- | --- | --- |
| SoloHost Validator (`validate_api.py` + `--preview-env`) | `Result: OK` / `OK (0 errors)` / `0` linter violations | SoloHost `contract.md` strict rules |
| Live Pi Mainnet Horizon Probe (`n=10`, `api.mainnet.minepi.com`) | `p50 = 144 ms`, `p95 = 550 ms`, `0 / 10` failures, `14` claimable balances parsed (`12` locked, `2` claimable, `0` unknown) | Manual Pi BlockExplorer checks |
| 6-Scenario Fault Replay (`SIMULATED REPLAY`, 20 runs) | `100%` pass (`6 / 6`), receipt seal `p50 = 0.016 ms`, `p95 = 0.077 ms`, `0` false alerts on HTTP 429, `0`-byte secret block | Generic TCP uptime monitor (no lockup/sweeper/chain proof) |
| Real 7-Day Mainnet Payment Replay (`3` active public accounts, `100` outgoing payments) | `0` LockGuard sweeper alerts (`0%` alert rate) vs `100` naive alerts (`100%` noise reduction on routine outgoing traffic) | Naive "alert on every outgoing payment" rule |
| 10,000-Receipt SHA-256 `verify-chain` | `106.31 ms` full verification; `1`-byte tamper at `seq #5000` caught (`CHAIN TAMPERED @ seq #5000`); DB size `7.05 MB` | Unchained logs / manual CSV inspection |
| Runtime Footprint (`node:22-alpine`, zero npm runtime deps) | Idle RSS `46.92 MB`; Docker image `164 MB` (`ghcr.io/crypto-mma/lockguard-desk:v1.3.0`, `linux/amd64` & `linux/arm64` verified) | SoloHost Grafana example (~450 MB+ image, ~100-150 MB idle RSS) |

Run tests, CLI verification, hygiene checks, census, and benchmarks locally:
```bash
npm test
npm run verify-chain
make lint-hygiene
make census
SOLOHOST_VALIDATOR_PATH=skills/solohost-package/scripts/validate_api.py make bench
```

---

## Live Pi Mainnet Census (`make census`)

Full breakdown, methodology, and honest limitations are documented in [`docs/MAINNET_CENSUS.md`](docs/MAINNET_CENSUS.md) with raw JSON in [`bench/mainnet-census.json`](bench/mainnet-census.json) (measured `2026-12-11T08:17:07.516Z` at ledger `30208770`, `142` paced Horizon requests, `0` HTTP 429 retries):

| Census Dimension (`n = 45` Active Public Keys) | Measured Result |
| --- | --- |
| Claimable Balances Inspected (`40` accounts) | `83` total, **`100%` parse completeness** (`0` `UNKNOWN`) |
| Lockup Predicate States & Structures | `81` `LOCKED`, `2` `CLAIMABLE_NOW`; `82` `not.abs_before` (`98.80%`), `1` `unconditional` (`1.20%`) |
| `LOCKED` Unlock Time Horizons | `<=24h: 1`, `1-7d: 2`, `7-30d: 21`, `30-365d: 38`, `>365d: 19` |
| 7-Day Outgoing Payments (`24` active senders) | `618` outgoing payments (`618` naive alerts vs `20` LockGuard 60m `>=85%` alerts) |
| Measured Alert Noise Reduction (empty allowlist) | **`96.76%`** (`618 -> 20`; peak 60m outflow ratio `p50 = 89.62%`, `max = 89.89%`) |

---

## 24-Hour Live Pi Mainnet Soak Test (`bench/soak-24h.json`)

Full 25-checkpoint (`#0..#24`) raw telemetry is published in [`bench/soak-24h.json`](bench/soak-24h.json) (captured via `scripts/soak-24h.mjs` against live `https://api.mainnet.minepi.com` at `pollIntervalSec: 60`):

| Soak Dimension | Measured Result (`v1.1.0` Verified) |
| --- | --- |
| Duration & Status | `86,400s` (24.0h, `2026-12-11T09:49:25Z` to `2026-12-12T09:49:25Z`, `status: completed`) |
| Live Horizon Polls (`GBKIF7...CGNG`) | `1,385 / 1,387` (`99.86%`, 2 transient non-429 errors recovered cleanly, `0` HTTP 429s) |
| Latency & Ledger Span | `p50 472 ms` / `p95 624 ms` across `+17,268` consecutive Mainnet ledgers (`#30,209,850` to `#30,227,118`) |
| Memory (RSS) | `72.45 MB` start, `54.47 MB - 77.50 MB` across 24h, `65.86 MB` finish (`0` memory leak) |
| Storage (SQLite WAL) | `4 KB` DB + `136.83 -> 474.80 KB` WAL during run; `60 KB` DB + `0 KB` WAL after clean checkpoint |
| SHA-256 Hash Chain | `23` live SHA-256 receipts (`1` snapshot + `22` real hourly lockup warnings as the `7.31 Pi` lockup counted down from `D-7` through `T-24h..T-7h`), `25/25` hourly checkpoints + post-run `verifyChain()` PASS (`0.46 ms`) |

---

## Screenshots (1440x900 Desktop Captures)

### 1. Live Pi Mainnet Watch (`LIVE MAINNET`)
![Live Pi Mainnet Watch](assets/screenshots/01-live-mainnet-watch.png)

### 2. Deterministic Fault Replay (`SIMULATED REPLAY`)
![Simulated Fault Replay](assets/screenshots/02-simulated-fault-replay.png)

### 3. Zero-Secret Local Seed Block & 1-Byte Tamper Detection
![Zero-Secret Seed Block and 1-Byte Tamper Detection](assets/screenshots/03-security-guards-tamper.png)

---

## Built During Pi Next Hackathon 2026 & Honest Limitations

LockGuard Desk was built from scratch during **Pi Next Hackathon 2026** and is released under the [MIT License](LICENSE).

**Honest scope & limitations:**
- **Read-only watchtower:** LockGuard Desk never requests private keys, never signs transactions, and cannot reverse or freeze an already broadcast sweeper transaction. Its purpose is early lockup visibility, rapid outflow alerting, Node `:31400` downtime tracking, and verifiable local audit receipts.
- **Non-hairpin NAT routers:** In SoloHost local mode, probing your own public IP from inside a home router that lacks hairpin NAT loopback can produce false `UNREACHABLE` reports. Configure your LAN IP in `NODE_HOST` or set `NODE_PROBE_ENABLED=false` in `config_options.yml`.
- **7-day real payment replay scope:** The live 7-day Mainnet payment sample in `bench/results.json` measures real public Horizon accounts at a specific UTC snapshot without ground-truth compromise labels; sweeper drain detection is verified deterministically in the `SIMULATED REPLAY` suite and unit tests.
- **Preview mode persistence:** When deployed with `PREVIEW_MODE=read-only-stateless`, each visitor's state lives only in an isolated in-memory session (`0 bytes` written to disk) and private/loopback/non-global IPv4/IPv6 Node targets are blocked by SSRF policy. Persistent 24/7 operation runs locally via Pi Desktop SoloHost.
