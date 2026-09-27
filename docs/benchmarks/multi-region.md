<!--
SPDX-License-Identifier: CC-BY-4.0
Copyright (c) 2026 VaporChain / muthu2201
Provenance: VAPOR-6eabb1be532bdef4
-->
# Multi-region benchmark: four validators on four continents

Every earlier benchmark ([mainnet-sim.md](./mainnet-sim.md)) ran four
validators on **one** machine, with zero network distance between them. This
run puts each validator in a different AWS region — Mumbai, Singapore,
Frankfurt, Virginia — and re-runs the same load campaign over the public
internet. It answers one question: *do ~1-second blocks hold when validators
are on different continents?*

Raw data: [`docs/benchmarks/raw/aws/`](./raw/aws/). Harness:
[`scripts/bench/aws/`](../../scripts/bench/aws/) — run on 2026-09-27, run id
`20260927-110956`, chain `vaporchaind` @ `0e35d14`.

---

## 1. Verdict

| question | answer |
|---|---|
| Do 1-second blocks hold across continents? | **Not quite: blocks are ~1.2 s.** Idle p50 **1.22 s** (single machine: 1.00 s); under load up to 500 tps p50 **1.28–1.33 s**, p95 ≤ 1.53 s. The extra ~0.2–0.3 s is network distance: the proposal and two vote steps each wait for 3 of the 4 validators, i.e. each node's second-closest peer (§4). |
| Does consensus stay healthy? | **Yes.** 600 blocks, **0** extra rounds at any load up to 500 tps, all 4 validators in sync at the end, each proposing an equal share (87–90 of 355 blocks under load). The only 2 extra rounds of the run were at 1,000 tps, past the knee, and the chain recovered by itself. |
| Throughput with every transaction included | **436.6 tps** (500-tps run, 15,000 / 15,000 mined, p95 finality 2.1 s) — up from ~186 tps on the single box, because each validator now has 2 dedicated vCPUs instead of sharing 4 with three others. |
| Sponsored-lane cap (50%) | **0.5000** max share per block over 2,408 sponsored txs, recomputed from the chain. |
| Fee floor | **0 / 9,000** below-floor txs admitted. |
| Gas-burn conservation | **61,469** txs: supply burned **== fees paid, to the wei** (7.413912995319473 CREDIT). |
| Load that halted the chain before (sponsored lane, 9b180e3) | **No halt**, no extra rounds, blocks p95 1.40 s. |
| Known issue reproduced | **F-4** (mempool accepts more than it can mine past the knee): at 1,000 tps, 28,136 accepted, 7,907 mined in the window; in settle-300, 438 of 9,000 accepted txs were not mined within the run's measurement window. Unchanged by geography; still open. |
| Cost | 2.50 instance-hours across two launches, **≈ $0.35 upper bound** (§6). |

**What to claim publicly:** "~1.2-second blocks and ~1.3 s median finality with
validators in Mumbai, Singapore, Frankfurt and Virginia; 437 tps with every
transaction included." Not "1-second blocks" — that is the single-machine
number.

---

## 2. Setup

| | |
|---|---|
| Validators | 4 × `m7i-flex.large` (2 vCPU, 8 GB, gp3 20 GB), Ubuntu 24.04, one per region: `ap-south-1` Mumbai, `ap-southeast-1` Singapore, `eu-central-1` Frankfurt, `us-east-1` Virginia |
| Load generator | 1 × `m7i-flex.large` in Mumbai, sending round-robin to all four validators' JSON-RPC over the public internet |
| Chain | same genesis recipe as the localnet (`scripts/localnet/localnet.sh init 4 200`: real gentx/collect-gentxs, mainnet economics v3, 200 funded load accounts), chain-id `vapor-aws-1`; `timeout_commit` 800 ms, 40M block gas, CometBFT default p2p rates |
| Network | public IPs, security groups admit p2p/RPC only from the other machines of the run |
| Control | AWS HTTPS APIs only, no SSH: user-data boots each machine, files arrive via presigned S3 GETs, status/results leave via presigned PUTs |
| Campaign | `scripts/bench/load-campaign.sh`, unchanged scenarios, 30 s each, 200 accounts; numbers read back from the chain by `chain-window.py` and `block-times.py` |

Measured TCP round-trip times (p50, ms, 40 samples each):

|  | Mumbai | Singapore | Frankfurt | Virginia |
|---|--:|--:|--:|--:|
| **Mumbai** | — | 62 | 127 | 185 |
| **Singapore** | 62 | — | 158 | 225 |
| **Frankfurt** | 127 | 158 | — | 91 |
| **Virginia** | 185 | 225 | 91 | — |

Load generator (Mumbai) → validators: 0.8 / 62 / 127 / 185 ms.

---

## 3. Results

Block intervals are BFT header times (the network's median clock), so they are
the chain's own view, not the load generator's.

| scenario | target tps | mined / sent | chain-sustained tps | finality p50 / p95 | block p50 / p95 / max | extra rounds |
|---|--:|--:|--:|--:|--:|--:|
| idle (5 min, 245 blocks) | — | — | — | — | **1.22 / 1.30 / 1.32 s** | 0 |
| native transfer | 200 | 6,000 / 6,000 (100%) | 170.5 ¹ | **1.34 / 2.04 s** | 1.30 / 1.39 / 1.48 s | 0 |
| native transfer | 500 | 15,000 / 15,000 (100%) | **436.6** | **1.36 / 2.14 s** | 1.32 / 1.40 / 1.49 s | 0 |
| ERC-20 transfer | 300 | 9,000 / 9,000 (100%) | 221.5 | 4.1 / 6.7 s | 1.29 / 1.41 / 1.51 s | 0 |
| Settle `pay` | 300 | 8,562 / 9,000 | 111.2 | 21.0 / 43.0 s | 1.33 / 1.53 / 1.72 s | 0 |
| mixed (1/3 each) | 300 | 8,776 / 9,000 ² | 205.1 | 6.1 / 10.8 s | 1.30 / 1.48 / 1.58 s | 0 |
| sponsored lane | 200 | 5,273 / 6,000 | 66.5 ³ | 1.8 / 46.4 s | 1.28 / 1.40 / 1.47 s | 0 |
| sub-floor spam | 300 | **0 / 9,000** | — | — | 1.25 / 1.32 / 1.35 s | 0 |
| native transfer | 1,000 | 7,907 / 28,136 † | 377.4 | 5.5 / 11.8 s | 1.25 / 2.05 / **5.88 s** | **2** (round 1) |

¹ The 200-tps run is limited by the offered load, not the chain.
² 224 rejected at the mempool by the generator's own nonce reuse
(`already known` 73, `replacement transaction underpriced` 151).
³ The lane cap working as designed: the sponsor's 500k-gas txs are held to
half of each block, so its backlog drains slowly while paying traffic flows
(p50 1.8 s); the backlog kept landing into the next window (607 sponsored txs).
† Past the knee. The generator reached ~940/s; the peak block (1,904 txs, the
full 40M gas) took 5.9 s to produce on 2 vCPUs, heights 576 and 578 needed a
second round, then the chain recovered on its own. Most of the accepted
backlog was never mined — F-4.

Comparison with the single machine (`r7-*`, same scenarios):

| | single box (4 vals, 4 vCPU shared) | four regions (2 vCPU each) |
|---|--:|--:|
| idle block time p50 | 1.00 s | **1.22 s** |
| transfer 200: finality p50 / p95 | 0.77 / 1.30 s | 1.34 / 2.04 s |
| transfer 500: mined | 12,497 / 13,963, p50 5.3 s | **15,000 / 15,000, p50 1.36 s** |
| best tps with 100% inclusion | ~186 | **436.6** |
| 1,904-tx block production | 6.9–7.65 s | 5.9 s |
| Settle 300 finality p50 | 20.5 s | 21.0 s |
| sponsored-lane max share | 0.5000 | 0.5000 |

Distance costs ~0.2–0.6 s of latency per block and per transaction; dedicated
CPU buys more than twice the throughput. Settle finality is unchanged because
it is set by declared gas limits (reserved 100% of the block with 50% used),
not by the network — see F-5 in [mainnet-sim.md](./mainnet-sim.md).

---

## 4. Why 1.2 s and not 1.0 s

A CometBFT height is `propose → prevote → precommit → commit`, then
`timeout_commit` (800 ms here). Each vote step waits for **+2/3 of voting
power — 3 of 4 validators** — so every validator waits for its *second-closest
peer* (plus itself). From the RTT table that is ~127–158 ms for Mumbai,
Singapore and Frankfurt and 185 ms for Virginia, i.e. about 60–110 ms one-way
per step. Proposal gossip plus two vote rounds adds ~0.3–0.4 s on top of the
800 ms commit timeout: **1.22 s measured**, with a tight spread (1.11–1.32 s)
and no timeouts.

The obvious config fix, **not measured here**: lower `timeout_commit` to
~600 ms to target ~1.0 s blocks across these regions. Whether that holds under
load (bigger blocks take longer to gossip and execute) needs its own run
before it is claimed. Validator placement matters as much: a set whose
second-closest peers are < 50 ms apart would sit near 1.0 s at the current
setting.

---

## 5. Findings

- **M-1 — "~1 s blocks" is a single-machine number.** Across four continents
  it is 1.22 s idle, 1.3 s under load. Landing page updated accordingly.
  Recommendation: publish 1.2 s, and test `timeout_commit = 600ms` on the next
  run.
- **M-2 — no consensus degradation from distance at ≤ 500 tps.** Zero extra
  rounds in the 545 blocks outside the 1,000-tps run (the only 2 were heights
  576 and 578, inside it); proposer share even; block p95 ≤ 1.53 s.
- **M-3 — throughput knee moved from ~250 tps to between 500 and 1,000 tps**
  with 2 dedicated vCPUs per validator. Block execution is still CPU-bound
  (1,904-tx block in 5.9 s); larger instances should move it further.
- **F-4 reproduced (open).** Past the knee the mempool admits far more than
  gets mined (20k+ at 1,000 tps). Geography does not change it; the fix
  recommended in mainnet-sim.md (mempool cap / backpressure) still applies.
- **Harness bug found and fixed during the run:** the first launch did not pass
  `--chain-id` to `vaporchaind start`, so no node started (InitChain rejects an
  empty chain-id). It was reproduced locally, fixed, and the whole run
  relaunched on fresh machines and a fresh genesis. That attempt's machines ran
  ~15 min and produced no data.

---

## 6. Cost

| launch | machines | instance-hours |
|---|---|--:|
| attempt 1 (no chain-id; torn down) | 5 × m7i-flex.large | 1.266 |
| attempt 2 (this data) | 5 × m7i-flex.large | 1.237 |
| **total** | | **2.503** |

At on-demand list prices (≤ $0.12/h for m7i-flex.large in these regions) that
is **≤ $0.30** of compute, plus ≈ $0.013 public IPv4, < $0.01 EBS, and cents of
inter-region data and S3 — **about $0.35 at most**, paid from Free-plan
credits. The benchmark IAM user cannot read billing, so this is computed from
instance lifetimes, not read from the bill; AWS Billing shows the exact figure
within ~24 h.

After the run every resource tagged with the run id was deleted and checked:
no instances, security groups, volumes, Elastic IPs or S3 buckets remain from
either launch.

---

## 7. Reproduce

```bash
(cd chain && make build) && (cd tools/loadgen && go build -o bin/loadgen .)
export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... AWS_DEFAULT_REGION=ap-south-1
pip install boto3
scripts/bench/aws/multiregion.py up        # ~2 min; chain starts by itself
scripts/bench/aws/multiregion.py status    # progress; campaign takes ~15 min
scripts/bench/aws/multiregion.py collect   # -> docs/benchmarks/raw/aws/
scripts/bench/aws/multiregion.py down      # terminate + delete everything
```

`RUNS`, `DURATION`, `IDLE_SEC` and `INSTANCE_TYPE` are honoured from the
environment. `localnet.sh init` needs `cast` (Foundry) for two keccak calls.
