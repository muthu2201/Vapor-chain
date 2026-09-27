#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 VaporChain / muthu2201
# Provenance: VAPOR-6eabb1be532bdef4
#
# Block interval and consensus-round statistics for a height window, read
# from CometBFT headers and commits:
#
#   scripts/bench/block-times.py <from_height> <to_height> [comet_rpc]
#
# interval(H) = header time of H+1 - header time of H (BFT time: the median
# of the precommit timestamps, so it is the network's view, not one node's).
# commit_round(H) > 0 means height H needed more than one round to commit,
# i.e. a proposal or its votes did not arrive before the round timed out.
import json
import sys
import urllib.request
from datetime import datetime


def get(url):
    return json.load(urllib.request.urlopen(url, timeout=30))["result"]


def ts(s):
    base, frac = s.rstrip("Z").split(".") if "." in s else (s.rstrip("Z"), "0")
    return datetime.fromisoformat(f"{base}.{frac[:6].ljust(6, '0')}+00:00").timestamp()


def pct(xs, p):
    if not xs:
        return None
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(p / 100 * (len(xs) - 1))))]


def main():
    h0, h1 = int(sys.argv[1]), int(sys.argv[2])
    comet = sys.argv[3] if len(sys.argv) > 3 else "http://127.0.0.1:26657"
    times, rounds, txs, proposers = {}, {}, {}, {}
    for h in range(h0, h1 + 2):
        c = get(f"{comet}/commit?height={h}")["signed_header"]
        times[h] = ts(c["header"]["time"])
        rounds[h] = int(c["commit"]["round"])
        proposers[h] = c["header"]["proposer_address"]
    for h in range(h0, h1 + 1):
        txs[h] = len(get(f"{comet}/block?height={h}")["block"]["data"]["txs"] or [])
    iv = {h: (times[h + 1] - times[h]) * 1000 for h in range(h0, h1 + 1)}
    ms = list(iv.values())
    empty = [iv[h] for h in iv if txs[h] == 0]
    loaded = [iv[h] for h in iv if txs[h] > 0]
    multi = sorted(h for h in range(h0, h1 + 1) if rounds[h] > 0)

    def stats(xs):
        if not xs:
            return None
        return {"n": len(xs), "mean_ms": round(sum(xs) / len(xs)), "p50_ms": round(pct(xs, 50)),
                "p95_ms": round(pct(xs, 95)), "p99_ms": round(pct(xs, 99)), "max_ms": round(max(xs)),
                "min_ms": round(min(xs))}

    out = {
        "from_height": h0, "to_height": h1, "blocks": len(ms),
        "interval_all": stats(ms), "interval_empty_blocks": stats(empty), "interval_nonempty_blocks": stats(loaded),
        "blocks_over_1s": sum(1 for x in ms if x > 1000), "blocks_over_2s": sum(1 for x in ms if x > 2000),
        "blocks_over_5s": sum(1 for x in ms if x > 5000),
        "multi_round_heights": len(multi), "max_commit_round": max(rounds[h] for h in range(h0, h1 + 1)),
        "multi_round_examples": multi[:20],
        "blocks_proposed": {p: sum(1 for h in range(h0, h1 + 1) if proposers[h] == p) for p in sorted(set(proposers.values()))},
    }
    print(json.dumps(out))


if __name__ == "__main__":
    main()
