# LockGuard Desk

**Zero-secret Pi Mainnet lockup countdown, sweeper outflow guard, Node `:31400` reachability monitor, and tamper-evident SHA-256 receipt watchtower built for Pi Desktop SoloHost and stateless read-only web preview.**

![LockGuard Desk Logo](assets/logo-1024.png)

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
2. Paste any 24-word seed phrase or `S...` secret key into the Public Key box to verify the browser wipes it immediately (`BLOCKED LOCALLY: 0 bytes sent`, 0 HTTP requests).
3. Click **Run Fault Replay** to execute the isolated 6-scenario `SIMULATED REPLAY` harness (lockup warning, `>=85%` sweeper outflow, Node `:31400` DOWN -> RECOVERED downtime receipt, Horizon 429 `DEGRADED(Horizon)` guard), then click **Test 1-Byte Tamper** to catch `CHAIN TAMPERED @ seq #N`.

### Option B: Local Docker Compose
```bash
docker compose -f docker-compose.dev.yml up --build
# Open http://127.0.0.1:8080
```

### Option C: Pi Desktop SoloHost Package (`solohost/`)
Paste [`solohost/docker-compose.yml`](solohost/docker-compose.yml) and [`solohost/config_options.yml`](solohost/config_options.yml) into Pi Desktop SoloHost. Both files pass the official `pi-node/solohost` validator API:

```text
$ python3 /tmp/solohost_validate_api.py solohost
SoloHost validation (authoritative) via https://solohost-nohcqud24xwnsmna.staging.piappengine.com/api/apps/validate

  [OK]   solohost

Result: OK

$ python3 /tmp/solohost_validate_api.py --preview-env solohost
Wrote solohost/.env (delete it after the local run)
```

---

## Architecture

```mermaid
flowchart LR
  UI["Browser SPA (Stitch Tokens, Zero CDN)"]
  Guard["Client Zero-Secret Guard (Base32 + CRC16, 0-byte seed block)"]
  Server["Node 22 HTTP Server :8080 (CSP frame-ancestors loopback)"]
  Horizon["Pi Mainnet Horizon API (api.mainnet.minepi.com)"]
  Probe["TCP :31400 Probe (SSRF Guard in Preview / NAT toggle in SoloHost)"]
  Rules["Rule Engine (Lockup D-7/D-1/H-1, Sweeper >=85%, Node Downtime)"]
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

- **Live Pi Mainnet Horizon Integration ([`src/core/horizon.js`](src/core/horizon.js#L1-L194), [`src/core/predicate.js`](src/core/predicate.js#L1-L237)):**
  - Queries `GET /accounts/{id}`, `GET /claimable_balances?claimant={id}`, and `GET /accounts/{id}/payments?limit=50&order=desc` on `https://api.mainnet.minepi.com`.
  - Recursively evaluates Horizon claimable balance predicates (`unconditional`, `not.abs_before` / `abs_before_epoch`, `abs_before`, `and`, `or`, `rel_before`) and safely tags unsupported/ambiguous predicates as `UNKNOWN` rather than guessing unlock times.
  - Enforces a polling interval floor (`POLL_INTERVAL_SEC >= 10` in [`src/config.js`](src/config.js#L44-L45)) within Horizon's observed `x-ratelimit-limit: 101` budget, and transitions explicitly to `DEGRADED(Horizon)` with exponential backoff on HTTP 429/5xx/timeouts (never showing false green).
- **Zero-Secret Key & Seed Guard ([`src/core/guard.js`](src/core/guard.js#L1-L185), [`public/guard-client.js`](public/guard-client.js#L1-L143)):**
  - Validates 56-character Stellar/Pi StrKey `G...` public keys via RFC 4648 Base32 decoding and CRC16-XMODEM checksum verification.
  - Rejects `S...` Ed25519 secret seeds, 12/24-word mnemonic passphrases, and 64-hex raw private keys client-side before any `fetch()` call (`0 bytes sent`) and again server-side as defense in depth.
- **Sweeper Outflow, Lockup Warning & Node `:31400` Rules ([`src/core/rules.js`](src/core/rules.js#L1-L237), [`src/core/probe.js`](src/core/probe.js#L1-L263)):**
  - Tracks D-7 / D-1 / H-1 and configurable `LOCKUP_WARN_HOURS` unlock windows.
  - Flags rapid outflows `>= SWEEPER_THRESHOLD_PCT` (default `85%`) of available balance within 60 minutes sent outside `ALLOWED_RECIPIENTS`.
  - Probes Pi Node TCP `:31400` with dual-mode safety: SSRF defense (blocking RFC1918, loopback, link-local, and private DNS records) + per-IP rate limiting in `PREVIEW_MODE=read-only-stateless`, and optional probe disable (`NODE_PROBE_ENABLED=false`) for non-hairpin NAT routers in SoloHost local mode.
- **Tamper-Evident SHA-256 Receipt Ledger ([`src/core/ledger.js`](src/core/ledger.js#L1-L361), [`src/cli/verify-chain.js`](src/cli/verify-chain.js#L1-L30)):**
  - Chains every receipt with `curr_hash = SHA-256(prev_hash || canonical_payload_json)` on Node 22 built-in `node:sqlite`, enforcing `MAX_RECEIPTS` rotation while keeping chain continuity intact.
  - Exposes `npm run verify-chain`, `GET /api/ledger/verify`, `GET /api/ledger/export?format=csv|json`, and isolated `POST /api/replay/tamper`.
- **Official SoloHost Package Contract ([`solohost/docker-compose.yml`](solohost/docker-compose.yml#L1-L34), [`solohost/config_options.yml`](solohost/config_options.yml#L1-L108)):**
  - Single primary UI service labeled `pi.ui.primary: "true"`, single loopback port `"127.0.0.1:${PORT:-18420}:8080"`, pinned image `ghcr.io/crypto-mma/lockguard-desk:v1.0.0`, Docker named volume `lockguard_data:/data`, explicit `healthcheck`, `preserve_if_blank: true` on `WEBHOOK_URL`, zero forbidden validator keys, and permissive loopback `Content-Security-Policy: frame-ancestors 'self' http://127.0.0.1:* http://localhost:*` in [`src/server.js`](src/server.js#L26-L35).

---

## Official Judgment Criteria Evidence

| Official Judgment Criteria (`https://minepi.com/pi-next/`) | LockGuard Desk Evidence |
| --- | --- |
| Alignment with the Mainnet Listing Guidelines *(SoloHost apps must meet the same standards of quality, functionality, and utility as Pi apps, but are subject to different listing requirements on SoloHost.)* | Official `validate_api.py solohost` returns `Result: OK` and `--preview-env` passes with 0 errors ([`solohost/docker-compose.yml`](solohost/docker-compose.yml), [`solohost/config_options.yml`](solohost/config_options.yml)). No `pi` prefix, zero Pi purple/gold colors, 1024x1024 logo ([`assets/logo-1024.png`](assets/logo-1024.png)), 3 desktop screenshots, [`PRIVACY.md`](PRIVACY.md) + `/privacy`, [`TERMS.md`](TERMS.md) + `/terms`. |
| Pi utility and alignment with overall community and ecosystem needs | Directly addresses Pi Node `:31400` uptime monitoring and Mainnet lockup-expiry / sweeper-outflow vigilance without ever touching user passphrases (`G...` Base32 + CRC16-XMODEM validation, recursive `claimable_balances` parser, `ALLOWED_RECIPIENTS` 85% outflow guard). |
| Technical completeness and innovation | Single zero-dependency Node 22 engine running both SoloHost local daemon and stateless read-only HTTPS preview; client + server 0-byte secret guard; preview SSRF + per-IP rate limiting; strict `LIVE MAINNET` vs `SIMULATED REPLAY` ledger isolation; reproducible `make bench` harness ([`bench/bench.mjs`](bench/bench.mjs)) and 22 passing automated tests ([`test/`](test/)). |
| UI/UX, accessibility, and ease of navigation | First 60-second flow built faithfully from Google Stitch institutional design tokens ([`public/styles.css`](public/styles.css), [`public/index.html`](public/index.html)): top Zero-Secret banner, 1-click **Sample Mainnet Watch**, 3 equal telemetry cards with both explicit text status labels and WCAG AA colors, keyboard navigation, and 1-click CSV/JSON receipt export. |
| Long-term utility on the Pi Mainnet blockchain | Continuous 24/7 watchtower for multiple `WATCH_PUBLIC_KEYS` with rate-limit-safe polling (`POLL_INTERVAL_SEC >= 10`), bounded SQLite receipt rotation (`MAX_RECEIPTS`), and SoloHost Docker named volume persistence suited for ongoing local Pi Desktop operation. |
| Uniqueness and distinctive use cases | Combines Pi Mainnet `claimable_balances` lockup tracking, rapid sweeper outflow heuristics, Pi Node `:31400` downtime-duration receipts, browser-level 0-byte seed blocking, and a verifiable SHA-256 SQLite audit chain in one lightweight 164 MB self-hosted container. |

---

## Measured Benchmark Results (`make bench`)

Full reproducible JSON output is recorded in [`bench/results.json`](bench/results.json) (see [`bench/README.md`](bench/README.md) and [`bench/baseline.md`](bench/baseline.md) for baselines and methodology). All values below are directly measured on Node.js `v22.23.5` (`darwin-arm64`) with `poll_interval_sec: 10`:

| Metric | Measured Result | Baseline / Reference |
| --- | --- | --- |
| SoloHost Validator (`validate_api.py` + `--preview-env`) | `Result: OK` / `OK (0 errors)` / `0` linter violations | SoloHost `contract.md` strict rules |
| Live Pi Mainnet Horizon Probe (`n=10`, `api.mainnet.minepi.com`) | `p50 = 151 ms`, `p95 = 527 ms`, `0 / 10` failures, `14` claimable balances parsed (`12` locked, `2` claimable, `0` unknown) | Manual Pi BlockExplorer checks |
| 6-Scenario Fault Replay (`SIMULATED REPLAY`, 20 runs) | `100%` pass (`6 / 6`), receipt seal `p50 = 0.014 ms`, `p95 = 0.035 ms`, `0` false alerts on HTTP 429, `0`-byte secret block | Generic TCP uptime monitor (no lockup/sweeper/chain proof) |
| Real 7-Day Mainnet Payment Replay (`4` active public accounts, `139` outgoing payments) | `0` LockGuard sweeper alerts (`0%` alert rate) vs `139` naive alerts (`100%` noise reduction on routine outgoing traffic) | Naive "alert on every outgoing payment" rule |
| 10,000-Receipt SHA-256 `verify-chain` | `22.18 ms` full verification; `1`-byte tamper at `seq #5000` caught (`CHAIN TAMPERED @ seq #5000`); DB size `7.05 MB` | Unchained logs / manual CSV inspection |
| Runtime Footprint (`node:22-alpine`, zero npm runtime deps) | Idle RSS `58.78 MB`; Docker image `164 MB` (`ghcr.io/crypto-mma/lockguard-desk:v1.0.0`) | SoloHost Grafana example (~450 MB+ image, ~100-150 MB idle RSS) |

Run tests, CLI verification, and benchmarks locally:
```bash
npm test
npm run verify-chain
make bench
make lint-hygiene
```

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

LockGuard Desk was built from scratch during **Pi Next Hackathon 2026** under the MIT License.

**Honest scope & limitations:**
- **Read-only watchtower:** LockGuard Desk never requests private keys, never signs transactions, and cannot reverse or freeze an already broadcast sweeper transaction. Its purpose is early lockup visibility, rapid outflow alerting, Node `:31400` downtime tracking, and verifiable local audit receipts.
- **Non-hairpin NAT routers:** In SoloHost local mode, probing your own public IP from inside a home router that lacks hairpin NAT loopback can produce false `UNREACHABLE` reports. Configure your LAN IP in `NODE_HOST` or set `NODE_PROBE_ENABLED=false` in `config_options.yml`.
- **7-day real payment replay scope:** The live 7-day Mainnet payment sample in `bench/results.json` measures real public Horizon accounts at a specific UTC snapshot without ground-truth compromise labels; sweeper drain detection is verified deterministically in the `SIMULATED REPLAY` suite.
- **Preview mode persistence:** When deployed with `PREVIEW_MODE=read-only-stateless`, receipts live only in memory (`0 bytes` written to disk) and private/loopback Node targets are blocked by SSRF policy. Persistent 24/7 operation runs locally via Pi Desktop SoloHost.
