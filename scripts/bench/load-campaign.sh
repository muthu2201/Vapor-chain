#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 VaporChain / muthu2201
# Provenance: VAPOR-6eabb1be532bdef4
#
# Load campaign against a running localnet (scripts/localnet/localnet.sh):
# runs tools/loadgen through every scenario, then proves gas-burn conservation
# over the whole campaign (acredit supply drop == sum of all gas fees paid).
#
#   scripts/bench/load-campaign.sh [out-dir] [accounts]
#
# Load accounts must already hold CREDIT + USDC: either init the localnet with
# N_LOAD_ACCOUNTS, or fund `loadgen accounts` addresses at runtime.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-$ROOT/docs/benchmarks/raw}"
ACC="${2:-200}"
BIN="${BIN:-$ROOT/chain/build/vaporchaind}"
NET_DIR="${NET_DIR:-$ROOT/.localnet}"
LOADGEN="$ROOT/tools/loadgen/bin/loadgen"
# endpoints default to the localnet; override to drive a remote network
# (scripts/bench/aws/ runs this against validators in four regions)
REST="${REST:-http://127.0.0.1:1317}"
COMET="${COMET:-http://127.0.0.1:26657}"
RPCS="${RPCS:-http://127.0.0.1:8545,http://127.0.0.1:8555,http://127.0.0.1:8565,http://127.0.0.1:8575}"
EVM="${RPCS%%,*}"
PREFIX="${PREFIX:-r7}"
USDC="${USDC:-$(jq -r .tusdc "$NET_DIR/accounts.json")}"
SPONSOR_KEY="${SPONSOR_KEY:-0x$("$BIN" keys unsafe-export-eth-key bundler --keyring-backend test --home "$NET_DIR/node0" 2>/dev/null)}"
BUNDLER_HEX="${BUNDLER_HEX:-$(jq -r .bundler_hex "$NET_DIR/accounts.json")}"
mkdir -p "$OUT"

height() { curl -s "$COMET/status" | jq -r .result.sync_info.latest_block_height; }
supply_at() { curl -s -H "x-cosmos-block-height: $1" "$REST/cosmos/bank/v1beta1/supply/by_denom?denom=acredit" | jq -r .amount.amount; }
settle() { # let the mempool drain and a couple of blocks pass between runs
  local h; h=$(height)
  until (($(height) >= h + 3)); do sleep 1; done
}

# scenario:rate
RUNS=(${RUNS:-transfer:200 transfer:500 erc20:300 settle:300 mixed:300 sponsored:200 lowfee:300 transfer:1000})

settle
H0=$(height)
S0=$(supply_at "$H0")
echo "campaign start height=$H0 acredit_supply=$S0" >&2
for r in "${RUNS[@]}"; do
  sc=${r%%:*}; rate=${r#*:}
  f="$OUT/$PREFIX-$sc-$rate.json"
  echo "== $sc @ $rate tps" >&2
  args=(run -scenario "$sc" -rate "$rate" -duration "${DURATION:-30s}" -accounts "$ACC" -rpc "$RPCS" -comet "$COMET" -token "$USDC" -out "$f")
  [[ $sc == sponsored ]] && args+=(-sponsor-key "$SPONSOR_KEY")
  a=$(height)
  "$LOADGEN" "${args[@]}" >/dev/null
  settle
  # objective view of the same window, read back from the chain; the lane
  # share is recomputed per block from the signers of the sponsored sender
  w=$(python3 "$ROOT/scripts/bench/chain-window.py" "$a" "$(($(height) - 1))" \
        "$EVM" "$COMET" "$BUNDLER_HEX")
  jq --argjson w "$w" '. + {chain_window: $w}' "$f" >"$f.tmp" && mv "$f.tmp" "$f"
  jq -c '{scenario, target_rate_tps, onchain_tps_sustained, inclusion_rate, reverted_onchain, max_sponsored_gas_share,
          chain: (.chain_window | {sustained_tps, peak_block, peak_gas_used_ratio, peak_gas_reserved_ratio, max_sponsored_gas_share})}' "$f" >&2
done
settle
H1=$(height)
S1=$(supply_at "$H1")

# Fees in blocks [H0, H1-1] are burned by the begin-blockers of [H0+1, H1],
# i.e. exactly the window between the two supply snapshots.
python3 - "$H0" "$H1" "$S0" "$S1" "$OUT/$PREFIX-burn-conservation.json" "$EVM" <<'EOF'
import json, sys, urllib.request
h0, h1, s0, s1, out, evm = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5], sys.argv[6]
def rpc(method, params):
    req = urllib.request.Request(evm, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(), {"content-type": "application/json"})
    return json.load(urllib.request.urlopen(req))["result"]
fees = txs = 0
for h in range(h0, h1):
    for r in rpc("eth_getBlockReceipts", [hex(h)]) or []:
        fees += int(r["gasUsed"], 16) * int(r["effectiveGasPrice"], 16)
        txs += 1
rep = {"from_height": h0, "to_height": h1, "evm_txs": txs, "gas_fees_paid_acredit": str(fees),
       "supply_before": str(s0), "supply_after": str(s1), "supply_burned_acredit": str(s0 - s1),
       "burned_equals_fees": s0 - s1 == fees}
json.dump(rep, open(out, "w"), indent=2)
print(json.dumps(rep))
sys.exit(0 if rep["burned_equals_fees"] else 1)
EOF
