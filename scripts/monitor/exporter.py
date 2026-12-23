#!/usr/bin/env python3
"""Prometheus exporter for RetinaX contract/RPC health.

Exposes the metrics expected by scripts/monitor/prometheus/alerts.yml:
- contract_rpc_latency_seconds (gauge)
- contract_transaction_errors_total (counter)

It polls Soroban JSON-RPC `getHealth` (and optionally `getLatestLedger`) and
serves /metrics for Prometheus.
"""

from __future__ import annotations

import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib import error, request

RPC_URL = os.getenv("RPC_URL", "https://soroban-testnet.stellar.org").rstrip("/")
LISTEN_HOST = os.getenv("EXPORTER_HOST", "0.0.0.0")
LISTEN_PORT = int(os.getenv("EXPORTER_PORT", "8000"))
POLL_INTERVAL = float(os.getenv("POLL_INTERVAL_SECONDS", "15"))
REQUEST_TIMEOUT = float(os.getenv("REQUEST_TIMEOUT_SECONDS", "10"))

_lock = threading.Lock()
_state = {
    "latency_seconds": 0.0,
    "errors_total": 0.0,
    "last_ok": 0.0,
    "last_poll_timestamp": 0.0,
    "last_error": "",
}


def _rpc_call(method: str, params: dict | None = None) -> dict:
    payload = {"jsonrpc": "2.0", "id": 1, "method": method}
    if params is not None:
        payload["params"] = params
    data = json.dumps(payload).encode("utf-8")
    req = request.Request(
        RPC_URL,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
        body = resp.read().decode("utf-8")
    return json.loads(body)


def poll_once() -> None:
    start = time.monotonic()
    err = ""
    ok = False
    try:
        health = _rpc_call("getHealth")
        # getLatestLedger is a cheap read that confirms RPC is serving Soroban data.
        _rpc_call("getLatestLedger")
        # Treat JSON-RPC error responses as failures.
        if isinstance(health, dict) and health.get("error"):
            raise RuntimeError(health["error"])
        ok = True
    except (error.URLError, error.HTTPError, TimeoutError, ValueError, RuntimeError) as exc:
        err = str(exc)
    latency = time.monotonic() - start

    with _lock:
        _state["latency_seconds"] = latency
        _state["last_poll_timestamp"] = time.time()
        if ok:
            _state["last_ok"] = 1.0
            _state["last_error"] = ""
        else:
            _state["last_ok"] = 0.0
            _state["errors_total"] += 1.0
            _state["last_error"] = err


def poll_loop() -> None:
    while True:
        poll_once()
        time.sleep(POLL_INTERVAL)


def render_metrics() -> str:
    with _lock:
        latency = _state["latency_seconds"]
        errors_total = _state["errors_total"]
        last_ok = _state["last_ok"]
        last_poll = _state["last_poll_timestamp"]

    lines = [
        "# HELP contract_rpc_latency_seconds Latency of Soroban RPC health/ledger probe in seconds.",
        "# TYPE contract_rpc_latency_seconds gauge",
        f"contract_rpc_latency_seconds {latency:.6f}",
        "# HELP contract_transaction_errors_total Total RPC probe failures observed by the exporter.",
        "# TYPE contract_transaction_errors_total counter",
        f"contract_transaction_errors_total {int(errors_total)}",
        "# HELP contract_rpc_up Whether the last RPC probe succeeded (1=ok, 0=error).",
        "# TYPE contract_rpc_up gauge",
        f"contract_rpc_up {int(last_ok)}",
        "# HELP contract_exporter_last_poll_timestamp_seconds Unix timestamp of the last probe.",
        "# TYPE contract_exporter_last_poll_timestamp_seconds gauge",
        f"contract_exporter_last_poll_timestamp_seconds {last_poll:.0f}",
        "",
    ]
    return "\n".join(lines)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802 (stdlib name)
        if self.path not in ("/metrics", "/healthz"):
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b"not found\n")
            return
        body = render_metrics().encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt: str, *args: object) -> None:  # quiet
        return


def main() -> None:
    poll_once()
    t = threading.Thread(target=poll_loop, daemon=True)
    t.start()
    server = HTTPServer((LISTEN_HOST, LISTEN_PORT), Handler)
    print(f"retinax-contract-exporter listening on {LISTEN_HOST}:{LISTEN_PORT} polling {RPC_URL}")
    server.serve_forever()


if __name__ == "__main__":
    main()
