# Monitoring & Alerting Setup

Setup, alerting and alert-response procedures for the RetinaX contract monitoring stack in `scripts/monitor/`.

## Architecture

The monitoring stack is built on a standard Docker-compose configuration:
- **Prometheus**: Metrics scraping and long-term time-series storage.
- **Alertmanager**: Routing alerts triggered by Prometheus rules.
- **Grafana**: Visualizing metrics and contract health.
- **Health Check Script**: A bash script (`health_check.sh`) designed to periodically ping the Soroban RPC and contract to verify liveness.

## 1. Monitoring Stack Bootstrap

1. Start stack:
   - `cd scripts/monitor`
   - `docker-compose up -d`
2. Verify services:
   - Grafana: `http://localhost:3000`
   - Prometheus: `http://localhost:9090`
   - Alertmanager: `http://localhost:9093`
3. Confirm containers are healthy:
   - `docker-compose ps`

## 2. Health Probe Configuration

1. Configure probe target:

```bash
export RPC_URL="https://rpc-futurenet.stellar.org"
export CONTRACT_ID="<DEPLOYED_CONTRACT_ID>"
```

2. Run health probe:

```bash
./scripts/monitor/health_check.sh
```

3. Expected output includes:
- `RPC is healthy.` or `RPC responded, assuming healthy for now.`
- `Health check completed successfully. 0 Errors.`

## 3. Alert Rules and Thresholds

### Existing Rules (`scripts/monitor/prometheus/alerts.yml`)

- `RPCDown` (critical): exporter unavailable for `> 1m`
- `HighErrorRate` (warning): `rate(contract_transaction_errors_total[5m]) > 5`
- `SlowRPCResponse` (warning): `contract_rpc_latency_seconds > 2.0` for `3m`

### Required Operational Thresholds

Use or extend Prometheus rules to include the following:

1. Contract invocation failures
- Warning: failure ratio `> 2%` over 5m
- Critical: failure ratio `> 5%` over 5m

2. Gas consumption anomalies
- Warning: per-method gas usage `> 2x` 7-day baseline for 10m
- Critical: per-method gas usage `> 3x` 7-day baseline for 10m

3. Unusual access patterns (possible breach)
- Warning: `EMRG_GRT` grants or auth-denied spikes `> 3x` baseline for 15m
- Critical: sustained spike `> 5x` baseline for 15m

4. Storage utilization approaching limits
- Warning: persistent storage utilization `>= 80%`
- Critical: persistent storage utilization `>= 90%`

## 4. Add/Update Alert Rules

1. Edit `scripts/monitor/prometheus/alerts.yml`
2. Add threshold rules for the four categories above
3. Reload Prometheus:
   - `curl -X POST http://localhost:9090/-/reload`
4. Validate active alerts page:
   - `http://localhost:9090/alerts`

### Add custom metrics

To track new contract metrics:
1. Ensure your exporter application or health script pushes metrics (e.g., via Prometheus Pushgateway) or exposes a `/metrics` endpoint.
2. Update `scripts/monitor/prometheus/prometheus.yml` to scrape the new endpoint.
3. Update or create new Dashboards in `scripts/monitor/grafana/dashboards`.

## 5. Dashboard Setup (Grafana)

Pre-provisioned files:
- Datasource: `scripts/monitor/grafana/provisioning/datasources/prometheus.yml`
- Dashboard provisioning: `scripts/monitor/grafana/provisioning/dashboards/dashboards.yml`
- Dashboard JSON: `scripts/monitor/grafana/dashboards/contract_health.json`

Steps:

1. Log in to Grafana (`admin/admin` default; rotate in production).
2. Confirm `Prometheus` datasource is healthy.
3. Open `Contract Health Dashboard`.
4. Add panels for:
- Invocation success/failure rate by contract
- p50/p95/p99 RPC latency
- Gas per method + baseline delta
- Unauthorized access/event anomaly counts
- Storage usage and forecast to threshold breach

## 6. On-Call Response Targets

- Critical alerts: acknowledge in `<= 5 minutes`, mitigation started in `<= 15 minutes`
- Warning alerts: acknowledge in `<= 30 minutes`

## 7. Monitoring Scripts Reference

### `scripts/monitor/health_check.sh`

Purpose:
- Basic RPC + contract liveness check.

Usage:

```bash
RPC_URL=<rpc> CONTRACT_ID=<id> ./scripts/monitor/health_check.sh
```

### `scripts/monitor/prometheus/prometheus.yml`

Purpose:
- Scrape configuration and alert file loading.

Current target:
- `contract-health-exporter` at `host.docker.internal:8000/metrics`

### `scripts/monitor/prometheus/alerts.yml`

Purpose:
- Alert rule definitions and severities.

### `scripts/monitor/docker-compose.yml`

Purpose:
- Local/ops stack orchestration for Prometheus, Alertmanager, Grafana.

## 8. Validation Checklist

- [ ] Alert rules loaded without parse errors
- [ ] Dashboard panels update with live data
- [ ] Test alert fired and delivered to Alertmanager receiver
- [ ] Contract ID tags updated after each deployment
- [ ] Runbook links included in on-call documentation

## 9. Alert Response

### `RPCDown`
- **Severity**: Critical
- **Description**: The Soroban RPC service or health exporter has been unreachable for > 1 minute.
- **Impact**: Applications cannot read from or deploy to the Stellar network. Users may experience total service failure.
- **Action Plan**:
  1. Check the availability of the RPC URL (default `https://rpc-futurenet.stellar.org`).
  2. Verify your network connection and DNS resolution.
  3. If using a local/private RPC node, check its docker container or systemctl status and its logs for `out of memory` or sync errors.

### `HighErrorRate`
- **Severity**: Warning
- **Description**: More than 5 transaction errors per second over the last 5 minutes.
- **Impact**: Users are likely failing to execute smart contract calls (e.g. invalid arguments, lacking authorization, or network congestion).
- **Action Plan**:
  1. Open the **Contract Health Dashboard** in Grafana to see the error spikes.
  2. Check recent contract deployments or DApp frontend updates that might have introduced breaking changes.
  3. Look at the Soroban CLI logs or application backend logs for specific transaction failure codes (e.g., `HostError`).

### `SlowRPCResponse`
- **Severity**: Warning
- **Description**: Contract RPC calls are taking longer than 2.0 seconds on average.
- **Impact**: Degraded user experience. DApp may feel laggy.
- **Action Plan**:
  1. Check the Soroban RPC load. If using a public RPC, consider migrating to a dedicated node.
  2. If using a private node, check host CPU, Memory, and Disk I/O (Stellar nodes can be IOPS-heavy).
