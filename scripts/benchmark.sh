#!/usr/bin/env bash
# Lightweight, real measurement of the running NEXUS AI desktop process.
# External inference processes (Ollama) are reported separately.
set -euo pipefail
BIN="${1:-src-tauri/target/debug/nexus-ai}"
START=$(date +%s%3N)
"$BIN" >/tmp/nexus-bench.log 2>&1 &
PID=$!
echo "launched pid=$PID"
for i in $(seq 1 40); do sleep 0.25; if kill -0 "$PID" 2>/dev/null; then break; fi; done
READY=$(date +%s%3N)
echo "startup_ms=$((READY-START))"
for i in $(seq 1 8); do
  sleep 1
  if [ -r "/proc/$PID/status" ]; then
    RSS=$(awk '/VmRSS:/ {print $2}' "/proc/$PID/status")
    echo "sample_${i}_rss_kb=$RSS"
  fi
done
echo "app_rss_from_statm_kb=$(awk '{print $2 * 4}' /proc/$PID/statm 2>/dev/null || echo 0)"
echo "ollama_models:"
curl -sS --max-time 2 http://127.0.0.1:11434/api/ps 2>/dev/null | head -c 400 || echo "unavailable"
kill "$PID" 2>/dev/null || true
wait "$PID" 2>/dev/null || true
echo "done"
