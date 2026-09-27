#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 VaporChain / muthu2201
# Provenance: VAPOR-6eabb1be532bdef4
#
# EC2 user-data for one benchmark validator (scripts/bench/aws/multiregion.py
# fills the @@...@@ placeholders with presigned S3 URLs). No SSH: the node's
# home arrives as a tarball once every machine's IP is known, and status,
# peer RTTs and logs go back to S3 through presigned PUTs.
# everything also goes to the serial console (ec2 get-console-output)
exec > >(tee /var/log/vapor-bench.log >/dev/console) 2>&1
set -x
BIN_URL='@@BIN_URL@@'
NODE_URL='@@NODE_URL@@'
STATUS_PUT='@@STATUS_PUT@@'
LOG_PUT='@@LOG_PUT@@'
BOOT_PUT='@@BOOT_PUT@@'
CHAIN_ID='@@CHAIN_ID@@'
W=/opt/vapor
mkdir -p $W && cd $W
put() { curl -s --retry 3 -X PUT --upload-file "$1" "$2" >/dev/null; }

# wait for this node's home (published after all instances have IPs)
until curl -sf -o node.tgz "$NODE_URL"; do sleep 5; done
until curl -sf -o vaporchaind.gz "$BIN_URL"; do sleep 5; done
gunzip -f vaporchaind.gz && chmod +x vaporchaind
tar xzf node.tgz # -> home/, peers.txt
put /var/log/vapor-bench.log "$BOOT_PUT"

ulimit -n 65536
nohup ./vaporchaind start --home home --chain-id "$CHAIN_ID" --json-rpc.api eth,net,web3,txpool,debug,vapor >node.log 2>&1 &

# one-off TCP RTT to every peer's p2p port (the path consensus traffic takes),
# in the background so status reporting starts immediately
echo null >rtt.json
python3 - <<'EOF' >rtt.tmp && mv rtt.tmp rtt.json &
import json, socket, time
peers = [l.split() for l in open("peers.txt") if l.strip()]
out = {}
time.sleep(60)  # let the peers come up
for name, ip in peers:
    xs = []
    for _ in range(40):
        for _ in range(3):
            try:
                t = time.perf_counter(); s = socket.create_connection((ip, 26656), timeout=5)
                xs.append((time.perf_counter() - t) * 1000); s.close(); break
            except OSError:
                time.sleep(1)
        time.sleep(0.05)
    xs.sort()
    out[name] = {"ip": ip, "n": len(xs), "min_ms": round(xs[0], 1), "p50_ms": round(xs[len(xs) // 2], 1),
                 "max_ms": round(xs[-1], 1)} if xs else None
print(json.dumps(out))
EOF

n=0
while true; do
  {
    echo '{"rtt":'; cat rtt.json; echo ',"status":'
    curl -s -m 5 localhost:26657/status || echo null
    echo ',"net_info_peers":'
    curl -s -m 5 localhost:26657/net_info | python3 -c 'import json,sys;print(json.load(sys.stdin)["result"]["n_peers"])' 2>/dev/null || echo null
    echo ',"loadavg":"'"$(cut -d' ' -f1-3 /proc/loadavg)"'","mem_avail_kb":'"$(awk '/MemAvailable/{print $2}' /proc/meminfo)"',"disk_used":"'"$(df -h / | awk 'NR==2{print $5}')"'"}'
  } >status.json
  put status.json "$STATUS_PUT"
  if ((n < 10 || n % 10 == 0)); then gzip -c node.log >node.log.gz && put node.log.gz "$LOG_PUT"; fi
  n=$((n + 1))
  sleep 30
done
