#!/bin/sh
# Host Monitor, two read-only jobs, both write to VictoriaMetrics only:
#  1. smart.py     -> NVMe SMART (only `nvme log smart` is run), every interval_s seconds.
#  2. collector.py -> per-container memory / swap / peaks / disk / network.

OPTS=/data/options.json
DEV="$(jq -r '.device // "/dev/nvme0"' "$OPTS")"
INTERVAL="$(jq -r '.interval_s // 300' "$OPTS")"
VM="$(jq -r '.victoria_url // ""' "$OPTS")"
METRICS="$(jq -r '.metrics // true' "$OPTS")"

log() { level=$1; shift; echo "$(date -u '+%Y-%m-%d %H:%M:%S') $level $*"; }

log INFO "Host Monitor started: device=$DEV interval=${INTERVAL}s vm=${VM:-off} metrics=$METRICS"
if [ "$METRICS" = "true" ]; then
  ( while true; do python3 /collector.py; log WARN "collector.py exited, restarting in 30 s"; sleep 30; done ) &
fi
( while true; do python3 /smart.py; log WARN "smart.py exited, restarting in 30 s"; sleep 30; done ) &
# PID 1 ignores SIGTERM by default: without this the add-on is killed after 10 s (exit 137) and stays in state "error".
trap 'kill $(jobs -p) 2>/dev/null; exit 0' TERM INT
wait
