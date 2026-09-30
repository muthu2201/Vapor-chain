// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 VaporChain / muthu2201
// Provenance: VAPOR-6eabb1be532bdef4

// Every number the game uses, with the file it comes from. Keep these in sync
// with the chain: the point of the simulator is that the rules are the real ones.

export const REPO = 'https://github.com/muthu2201/Vapor-chain'
export const blob = (path: string) => `${REPO}/blob/main/${path}`
export const GOOD_FIRST_ISSUES = `${REPO}/labels/good%20first%20issue`
export const PLAY_URL = 'https://muthu2201.github.io/Vapor-chain/play/'

export const facts = {
  // chain/app/genesis.go, chain/lane/lane.go
  blockGasM: 40, // 40,000,000 gas per block
  sponsoredCapPct: 50, // sponsored transactions may use at most half of a block
  // docs/benchmarks/multi-region.md
  laneMaxMeasured: '0.5000',
  sponsoredTxsMeasured: '2,408',
  spamRejected: '0 of 9,000',
  // chain/app/genesis.go: feemarket MinGasPrice = 1e9 acredit
  floorGwei: 1,
  // docs/benchmarks/mainnet-sim.md, finding F-1 (localnet: 60-block epochs)
  v1FreeGasPerApp: 2_000_000,
  v1RegistrationUsd: 0.01,
  v1EpochBlocks: 60,
  // chain/x/apps/keeper/keeper.go BaseQuota; scripts/testnet/testnet.config.json
  gasPerBondedUsdc: 2_500,
  registrationUsd: 10,
  unbondingDays: 21,
  prodEpochBlocks: 86_400,
  // ARCHITECTURE.md: app_share + quota_weight * sponsor_max_fee / credit_price = 0.5 + 0.4
  appShare: 0.5,
  maxQuotaValuePerFeeDollar: 0.4,
}

export const code = {
  lane: blob('chain/lane/lane.go'),
  floor: blob('chain/app/genesis.go'),
  quota: blob('chain/x/apps/keeper/keeper.go'),
  sybil: blob('docs/security/sybil-resistance.md'),
  f1: blob('docs/benchmarks/mainnet-sim.md'),
  results: blob('docs/benchmarks/multi-region.md'),
}
