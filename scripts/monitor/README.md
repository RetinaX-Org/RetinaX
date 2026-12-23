# RetinaX Monitoring

This directory contains a small Prometheus + Alertmanager + Grafana stack and a lightweight exporter that exposes the contract/RPC metrics referenced by the alert rules.

## Components

- `exporter.py` — polls Soroban JSON-RPC (`getHealth`, `getLatestLedger`) and exposes Prometheus metrics on `/metrics`.
- `prometheus/` — Prometheus config and alert rules.
- `alertmanager/` — Alertmanager config.
- `grafana/` — dashboard + provisioning.
- `docker-compose.yml` — runs the full stack.

## Metrics exposed by the exporter

The alerts in `prometheus/alerts.yml` expect:

- `contract_transaction_errors_total` (counter): incremented when an RPC probe fails.
- `contract_rpc_latency_seconds` (gauge): duration of the last RPC probe.

Additional helper metrics:

- `contract_rpc_up` (gauge): `1` when the last probe succeeded, `0` otherwise.
- `contract_exporter_last_poll_timestamp_seconds` (gauge).

## Running locally

```bash
cd scripts/monitor
RPC_URL=https://soroban-testnet.stellar.org docker compose up -d
```

Endpoints:

- Exporter: http://localhost:8000/metrics
- Prometheus: http://localhost:9090
- Alertmanager: http://localhost:9093
- Grafana: http://localhost:3000 (admin/admin)

## Verifying the RPCDown alert

The `RPCDown` alert fires when Prometheus cannot scrape the exporter (`up{job="contract-health-exporter"} == 0`). To exercise it in a test:

```bash
cd scripts/monitor
docker compose stop contract-exporter
# wait ~1-2 minutes, then check Prometheus alerts:
# http://localhost:9090/alerts
docker compose start contract-exporter
```

To simulate probe errors (increments `contract_transaction_errors_total` and drives `contract_rpc_up` to 0), point the exporter at an unreachable RPC and restart it:

```bash
cd scripts/monitor
RPC_URL=http://127.0.0.1:9 docker compose up -d --force-recreate contract-exporter
```

## Health check script

`scripts/monitor/health_check.sh` performs a one-shot RPC + contract check using the Stellar/Soroban CLI. It is useful for cron/CI probes but is separate from the Prometheus exporter.
