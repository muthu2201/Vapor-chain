// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 VaporChain / muthu2201
// Provenance: VAPOR-6eabb1be532bdef4

// Builds the web version for GitHub Pages: https://muthu2201.github.io/Vapor-chain/play/
//
//   npm run build:pages
//
// Exports with Expo (base URL /Vapor-chain/play, set in app.json), adds the
// description and link-preview tags, then replaces docs/play/ with the result.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(app, 'dist')
const target = join(app, '..', '..', 'docs', 'play')

rmSync(dist, { recursive: true, force: true })
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', 'dist'], { cwd: app, stdio: 'inherit' })

const url = 'https://muthu2201.github.io/Vapor-chain/play/'
const title = 'VaporChain Simulator'
const desc = 'Run the chain, try to break it: build blocks, stop spam and try to steal free gas. Three levels, about 5 minutes. Nothing in it has value.'
const image = 'https://muthu2201.github.io/Vapor-chain/og.png'
const meta = [
  `<meta name="description" content="${desc}">`,
  `<meta property="og:type" content="website">`,
  `<meta property="og:url" content="${url}">`,
  `<meta property="og:title" content="${title}">`,
  `<meta property="og:description" content="${desc}">`,
  `<meta property="og:image" content="${image}">`,
  `<meta name="twitter:card" content="summary_large_image">`,
  `<meta name="twitter:title" content="${title}">`,
  `<meta name="twitter:description" content="${desc}">`,
  `<meta name="twitter:image" content="${image}">`,
  // no white flash before the app paints; matches the app's light and dark backgrounds
  `<style>html,body{background:#EEF2F0}@media (prefers-color-scheme: dark){html,body{background:#0B1517}}</style>`,
].join('\n    ')

const indexPath = join(dist, 'index.html')
let html = readFileSync(indexPath, 'utf8')
if (!html.includes('</head>')) throw new Error('unexpected index.html')
html = html.replace('<meta httpEquiv="X-UA-Compatible" content="IE=edge" />\n', '').replace('</head>', `    ${meta}\n  </head>`)
writeFileSync(indexPath, html)
rmSync(join(dist, 'metadata.json'), { force: true })

if (existsSync(target)) rmSync(target, { recursive: true })
cpSync(dist, target, { recursive: true })
console.log(`web build copied to ${target}`)
