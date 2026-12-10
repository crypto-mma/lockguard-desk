# Terms of Service - LockGuard Desk

**Effective Date:** December 2026

## 1. Informational Monitoring Only
LockGuard Desk is an independent, open-source, read-only security watchtower for monitoring Pi Mainnet public keys (`G...`), claimable balance lockup schedules, rapid outflow heuristics, and Pi Node TCP `:31400` reachability. It does not custody assets, sign transactions, recover compromised wallets, or provide financial, legal, or investment advice.

## 2. Independence
LockGuard Desk is an independent project built during Pi Next Hackathon 2026. It is not affiliated with, endorsed by, or operated by Pi Core Team or SocialChain.

## 3. Live Mainnet vs Simulated Replay Separation
LockGuard Desk strictly labels live Pi Mainnet Horizon data as `LIVE MAINNET` and deterministic fault-injection checks as `SIMULATED REPLAY`. Simulated events run in an isolated in-memory ledger and never represent real blockchain transactions. Always verify critical blockchain balances and transactions directly on Pi BlockExplorer (`https://blockexplorer.minepi.com/mainnet`).

## 4. Authorized Node Probing
You agree to run TCP `:31400` reachability probes only against Node hosts that you own or are authorized to monitor. In public preview mode (`PREVIEW_MODE=read-only-stateless`), probing RFC1918, loopback, link-local, and private DNS targets is blocked automatically.

## 5. Warranty Disclaimer
This software is provided "AS IS" under the MIT License without warranty of any kind. Users remain solely responsible for securing their own wallet credentials offline.
