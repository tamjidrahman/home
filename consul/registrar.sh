#!/bin/sh
# Register / deregister all services in /services/*.json with the local
# Consul agent. Designed to run as PID 1 in a compose sidecar container
# with `network_mode: host` so 127.0.0.1:8500 reaches Consul.

set -e

CONSUL_URL=${CONSUL_URL:-http://127.0.0.1:8500}
SERVICES_DIR=${SERVICES_DIR:-/services}

register_all() {
  for svc in "$SERVICES_DIR"/*.json; do
    [ -f "$svc" ] || continue
    curl -fsS -X PUT --data-binary @"$svc" \
      "$CONSUL_URL/v1/agent/service/register"
    echo "registered $(basename "$svc" .json)"
  done
}

deregister_all() {
  for svc in "$SERVICES_DIR"/*.json; do
    [ -f "$svc" ] || continue
    id=$(basename "$svc" .json)
    curl -fsS -X PUT "$CONSUL_URL/v1/agent/service/deregister/$id" || true
    echo "deregistered $id"
  done
}

register_all
trap 'deregister_all; exit 0' TERM INT
# Block forever — keeps the sidecar in `up` state so docker stop triggers the trap.
tail -f /dev/null &
wait $!
