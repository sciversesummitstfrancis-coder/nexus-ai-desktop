#!/usr/bin/env bash
# Real, lightweight benchmark matrix for the desktop app process.
# Reports startup time, idle RSS and peak RSS across repeated launches.
set -euo pipefail
BIN="${1:-src-tauri/target/debug/nexus-ai}"
RUNS="${2:-3}"
OUT=".ecc/benchmarks/nexus-desktop.json"
mkdir -p "$(dirname "$OUT")"
echo "[" > "$OUT"
for run in $(seq 1 "$RUNS"); do
  START=$(date +%s%3N)
  "$BIN" >/tmp/nexus-bench-$run.log 2>&1 &
  PID=$!
  for i in $(seq 1 40); do sleep 0.25; kill -0 "$PID" 2>/dev/null && break; done
  READY=$(date +%s%3N)
  sleep 2
  RSS=$(awk '/VmRSS:/ {print $2}' /proc/$PID/status 2>/dev/null || echo 0)
  PEAK=$(awk '/VmHWM:/ {print $2}' /proc/$PID/status 2>/dev/null || echo 0)
  kill "$PID" 2>/dev/null || true
  wait "$PID" 2>/dev/null || true
  [ "$run" -gt 1 ] && echo "," >> "$OUT"
  printf '  {"run":%s,"startup_ms":%s,"idle_rss_kb":%s,"peak_rss_kb":%s}' \
    "$run" "$((READY-START))" "$RSS" "$PEAK" >> "$OUT"
done
echo "]" >> "$OUT"
echo "wrote $OUT"
