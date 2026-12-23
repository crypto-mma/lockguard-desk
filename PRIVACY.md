# Privacy Policy - LockGuard Desk

**Effective Date:** December 2026

## 1. Zero-Secret Guarantee
LockGuard Desk is a read-only, non-custodial security watchtower for Pi Mainnet public keys and Pi Node reachability. It never requests, transmits, logs, or stores Pi passphrases, 12/24-word mnemonic seed phrases, or `S...` Ed25519 secret keys.

- Browser-side guards (`public/guard-client.js`) detect and wipe secret keys and seed phrases locally before any HTTP request is created (`0 bytes` transmitted).
- Server-side guards (`src/core/guard.js`) re-validate every input with RFC 4648 Base32 decoding and CRC16-XMODEM checksum verification for 56-character `G...` public keys only.

## 2. Public Blockchain Data Only
LockGuard Desk queries publicly accessible Pi Mainnet Horizon API endpoints (`https://api.mainnet.minepi.com/accounts/{id}`, `/claimable_balances`, and `/payments`) using only the `G...` public keys you choose to watch.

## 3. Data Storage by Runtime Mode
- **Read-Only Stateless Preview (`PREVIEW_MODE=read-only-stateless`):** Operates strictly in memory. Zero bytes are written to server disk. Per-IP rate limiting and SSRF protections block private, loopback, and link-local hosts.
- **SoloHost Local Mode (`PREVIEW_MODE=solohost`):** Tamper-evident SHA-256 receipts and the public `G...` addresses you choose to watch are stored solely inside your local Docker named volume (`lockguard_data:/data/lockguard.db`). A built-in rotation cap (`MAX_RECEIPTS`, default `100000`) bounds disk usage while preserving hash-chain continuity.

## 4. Optional Webhooks
If you explicitly configure `WEBHOOK_URL` in SoloHost local mode, alert payloads for `WARN` and `ALERT` receipts are sent directly from your local container to your chosen endpoint (Discord, Slack, or generic JSON). `WEBHOOK_URL` is stored as a `password` option with `preserve_if_blank: true` and is never printed in logs or UI responses.

## 5. No Accounts, Tracking Cookies, or Trackers
LockGuard Desk requires no sign-in and uses no tracking cookies, third-party analytics, or advertising trackers. Stateless preview mode (`PREVIEW_MODE=read-only-stateless`) sets only an opaque `HttpOnly` session cookie (`lg_preview_sid`) to keep each visitor's in-memory session isolated. SoloHost local mode sets no cookies.
