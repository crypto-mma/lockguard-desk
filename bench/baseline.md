# Named Baselines

LockGuard Desk is evaluated against three concrete, publicly documented baselines:

1. **Manual Pi BlockExplorer + Pi Desktop Check**
   - Source: `https://blockexplorer.minepi.com/mainnet` and Pi Desktop Node UI (`https://minepi.com/pi-next/`)
   - Capability: Manual point-in-time balance, claimable balance, and node status inspection. No automated lockup countdown alerting, no sweeper outflow correlation, no local seed/passphrase guard, and no tamper-evident receipt ledger.

2. **Generic TCP Port / Uptime Monitor (e.g., UptimeRobot TCP Port Monitor)**
   - Source: `https://uptimerobot.com/port-monitoring/`
   - Capability: External TCP port up/down pings (for example `:31400`). No awareness of Pi Mainnet Horizon `claimable_balances` predicates, no sweeper outflow heuristics, requires external SaaS account, and emits no cryptographically chained local audit receipts.

3. **SoloHost Official Example App: Grafana (`examples/web-app` / `grafana/grafana`)**
   - Source: `https://github.com/pi-node/solohost` (`skills/solohost-package/examples/`)
   - Capability: Official SoloHost reference package demonstrating loopback UI embedding (`pi.ui.primary: "true"`) and Docker named volumes. General-purpose observability dashboard (~450 MB+ container image, ~100-150 MB idle RSS, requires separate datasource configuration) rather than a dedicated zero-secret Pi Mainnet lockup/sweeper/node watchtower.

4. **Naive Outgoing Payment Alerting Baseline (7-Day Real Mainnet Payment Replay)**
   - Rule: Alert on every outgoing native Pi payment (`direction === "OUT"`).
   - Comparison: LockGuard Desk's Sweeper Outflow heuristic (`>= 85%` of available balance within 60 minutes to destinations outside `ALLOWED_RECIPIENTS`) filters routine transfers while catching sudden wallet-drain bursts.
