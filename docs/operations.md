# Operations Guide

This runbook covers day-2 operations for deployed RetinaX contracts.

## 1. Monitoring Setup

See [Monitoring & Alerting Setup](runbook/monitoring.md) for the Prometheus, Alertmanager and Grafana stack, health probes, alert thresholds and response targets.

## 2. Backup Procedures

## 2.1 What to back up

1. Deployment descriptors in `deployments/`
2. Release artifacts and checksums in `dist/`
3. Monitoring config under `scripts/monitor/`
4. Environment/config values used by integrators (contract IDs, network aliases)

## 2.2 Backup cadence

- After every deployment
- Daily snapshot of `deployments/` and `dist/` for active networks
- Before and after each upgrade/migration event

## 2.3 Backup commands

Create deterministic build artifacts:

```bash
./scripts/build_release_artifacts.sh
```

Archive deployment metadata:

```bash
tar -czf backups/deployments-$(date +%Y%m%d-%H%M%S).tgz deployments/
```

Archive release artifacts:

```bash
tar -czf backups/dist-$(date +%Y%m%d-%H%M%S).tgz dist/
```

## 2.4 Restore process

1. Restore descriptor backup to a staging path
2. Validate contract IDs and checksums
3. Repoint applications/indexers to restored contract ID
4. Run smoke checks (`version`, read-only method invocations)

## 3. Troubleshooting Guide

## 3.1 Deployment failures

Symptoms:

- `WASM file not found`
- `DEPLOYMENT_CONTRACT_ID` missing
- contract invoke verification fails

Actions:

1. Confirm build output exists in `target/wasm32-unknown-unknown/release/`
2. Validate Soroban network and key config (`soroban network ls`, `soroban keys ls`)
3. Re-run deployment with shell tracing:

```bash
bash -x ./scripts/deploy.sh testnet vision_records
```

## 3.2 Elevated authorization failures

Symptoms:

- Spikes in unauthorized tx failures
- New `AccessViolationEvent` volume increases

Actions:

1. Identify `caller`, `action`, and `required_permission` from emitted violation events
2. Correlate with release time and caller source
3. Verify role/admin-tier assignments and whitelist state
4. If malicious pattern is confirmed, rotate admin keys and enforce stricter allowlists

## 3.3 RPC health incidents

Symptoms:

- `RPCDown` alert firing
- timeouts in client flows

Actions:

1. Run `./scripts/monitor/health_check.sh`
2. Check RPC availability and latency from your environment
3. Fail over to alternate RPC endpoint if configured
4. Reprocess failed transactions after RPC recovers

## 4. Performance Tuning Tips

## 4.1 Contract and transaction patterns

1. Prefer batch APIs where available (for example, batch record/access updates)
2. Avoid unnecessary write calls; use read-only checks before mutating
3. Keep request payloads bounded to reduce simulation and execution overhead

## 4.2 RPC and client tuning

1. Use `simulateTransaction` before submission to size resource budgets
2. Use request retry with exponential backoff for transient RPC errors
3. Avoid concurrent submits from one source account without sequence coordination

## 4.3 Monitoring-driven optimization

1. Track p95/p99 invocation latency
2. Track per-method error rates and failure causes
3. Alert on abrupt changes in `AccessViolationEvent` frequency

## 5. Upgrade Procedures

See the [Contract Upgrade Playbook](runbook/upgrades.md) for the upgrade workflow, canary strategy and rollback steps.

### 5.1 Rollback decision triggers

Rollback immediately when any of the following are true:

1. sustained critical alerts (`RPCDown` or equivalent service outage)
2. authorization bypass or unexpected permission grants
3. persistent elevated error rates after the normal warm-up window
4. data consistency or migration correctness failures

Rollback action: repoint clients/indexers to the previous known-good contract ID using deployment backup metadata.
