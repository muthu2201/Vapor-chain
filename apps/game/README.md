<!--
SPDX-License-Identifier: CC-BY-4.0
Copyright (c) 2026 VaporChain / muthu2201
Provenance: VAPOR-6eabb1be532bdef4
-->
# VaporChain Simulator

A short game that teaches how VaporChain works by letting you run its rules:

1. **Block Builder**: fill a block without letting sponsored (free) gas take more than half. That's the lane cap every validator enforces.
2. **Spam Wave**: be the 1 gwei fee floor. Bounce the bots and let real users in.
3. **Fake App Farmer**: play the attacker. Farm free gas under the old rules (finding F-1), then try to beat the fix (bonded quota).

Every number comes from the chain's code or benchmarks; see `src/facts.ts` for each source. It's a simplified simulation: nothing in it has value, there's no wallet and no token.

- Web: <https://muthu2201.github.io/Vapor-chain/play/> (built into `docs/play/`)
- Android: built with EAS from this folder (`eas.json`, profile `preview` gives an installable APK)

## Run it

```bash
cd apps/game
npm install          # this app uses npm, not the repo's pnpm workspace
npm run web          # or: npm run android (needs Expo Go or an emulator)
npm run typecheck
```

## Publish the web version

```bash
npm run build:pages  # exports with base URL /Vapor-chain/play and replaces docs/play/
```

Commit `docs/play/` with the source change. GitHub Pages serves it from `main`.

## Add a level

Levels live in `src/levels/`. A level gets `onDone` and `onExit`, teaches one real rule, and ends by linking to the code that enforces it. Put every number it uses in `src/facts.ts` with its source. Ideas: **Chain Halt** (PrepareProposal and ProcessProposal disagree) and **Four Continents** (block time from validator round trips).
