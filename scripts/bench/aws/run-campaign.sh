#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 VaporChain / muthu2201
# Provenance: VAPOR-6eabb1be532bdef4
#
# Runs on the load-generator machine of the multi-region benchmark:
#   1. wait for all validators to be in consensus
#   2. TCP RTT from here to every validator's JSON-RPC
#   3. idle baseline: block times with no load
#   4. scripts/bench/load-campaign.sh against all four validators
#   5. per-scenario block intervals and consensus rounds (block-times.py)
# env.sh (written by multiregion.py) provides VALS ("name=ip ..."), USDC,
# SPONSOR_KEY, BUNDLER_HEX and optionally RUNS / DURATION / IDLE_SEC.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"
source env.sh
OUT="$ROOT/results"
mkdir -p "$OUT"
read -ra PAIRS <<<"$VALS"
IPS=(); NAMES=()
for p in "${PAIRS[@]}"; do NAMES+=("${p%%=*}"); IPS+=("${p#*=}"); done
export COMET="http://${IPS[0]}:26657" REST="http://${IPS[0]}:1317"
RPCS=""; for ip in "${IPS[@]}"; do RPCS+="http://$ip:8545,"; done
export RPCS="${RPCS%,}" USDC SPONSOR_KEY BUNDLER_HEX PREFIX=aws
log() { echo "[$(date -u +%H:%M:%S)] $*"; }
height() { curl -s -m 5 "$1/status" | jq -r .result.sync_info.latest_block_height 2>/dev/null || echo 0; }

log "waiting for ${#IPS[@]} validators: ${VALS}"
for _ in $(seq 1 180); do
  ok=0
  for ip in "${IPS[@]}"; do h=$(height "http://$ip:26657"); [[ $h =~ ^[0-9]+$ ]] && ((h >= 5)) && ok=$((ok + 1)); done
  ((ok == ${#IPS[@]})) && break
  hs=""; for ip in "${IPS[@]}"; do hs+="$(height "http://$ip:26657") "; done
  log "waiting: heights [ $hs]"
  sleep 10
done
((ok == ${#IPS[@]})) || { log "validators not up ($ok/${#IPS[@]})"; exit 1; }
for i in "${!IPS[@]}"; do log "${NAMES[$i]} ${IPS[$i]} height=$(height "http://${IPS[$i]}:26657")"; done

python3 - "${PAIRS[@]}" >"$OUT/rtt-loadgen.json" <<'EOF'
import json, socket, sys, time
out = {}
for p in sys.argv[1:]:
    name, ip = p.split("=")
    xs = []
    for _ in range(40):
        t = time.perf_counter(); s = socket.create_connection((ip, 8545), timeout=5)
        xs.append((time.perf_counter() - t) * 1000); s.close(); time.sleep(0.05)
    xs.sort()
    out[name] = {"ip": ip, "min_ms": round(xs[0], 1), "p50_ms": round(xs[len(xs) // 2], 1), "max_ms": round(xs[-1], 1)}
print(json.dumps(out))
EOF
log "rtt from loadgen: $(cat "$OUT/rtt-loadgen.json")"

a=$(height "$COMET"); log "idle baseline ${IDLE_SEC:-300}s from height $a"
sleep "${IDLE_SEC:-300}"
b=$(height "$COMET")
python3 scripts/bench/block-times.py "$a" "$((b - 1))" "$COMET" >"$OUT/idle-block-times.json"
log "idle: $(jq -c '{blocks, interval_all, multi_round_heights, max_commit_round}' "$OUT/idle-block-times.json")"

c0=$(height "$COMET")
log "campaign start height=$c0 runs=${RUNS:-default}"
rc=0
DURATION="${DURATION:-30s}" scripts/bench/load-campaign.sh "$OUT" 200 || rc=$?
c1=$(height "$COMET")
log "campaign end height=$c1 (exit $rc)"

for f in "$OUT"/aws-*.json; do
  [[ $f == *burn-conservation* ]] && continue
  w0=$(jq -r '.chain_window.from_height // empty' "$f"); w1=$(jq -r '.chain_window.to_height // empty' "$f")
  [[ -n $w0 && -n $w1 ]] || continue
  bt=$(python3 scripts/bench/block-times.py "$w0" "$w1" "$COMET")
  jq --argjson b "$bt" '. + {block_times: $b}' "$f" >"$f.tmp" && mv "$f.tmp" "$f"
  log "$(basename "$f"): $(jq -c '{scenario, target_rate_tps, tps: .chain_window.sustained_tps, fin_p50: .latency_ms.p50, fin_p95: .latency_ms.p95,
      bt_p50: .block_times.interval_all.p50_ms, bt_p95: .block_times.interval_all.p95_ms, bt_max: .block_times.interval_all.max_ms,
      multi_round: .block_times.multi_round_heights}' "$f")"
done
python3 scripts/bench/block-times.py "$c0" "$((c1 - 1))" "$COMET" >"$OUT/campaign-block-times.json"

for i in "${!IPS[@]}"; do
  curl -s -m 5 "http://${IPS[$i]}:26657/status" | jq -c --arg n "${NAMES[$i]}" '{node: $n, height: .result.sync_info.latest_block_height, catching_up: .result.sync_info.catching_up}'
done | jq -s . >"$OUT/final-sync.json"
log "final sync: $(jq -c . "$OUT/final-sync.json")"
log "DONE rc=$rc"
exit "$rc"
