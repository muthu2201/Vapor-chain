// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 VaporChain / muthu2201
// Provenance: VAPOR-6eabb1be532bdef4

import { Platform, useColorScheme } from 'react-native'

// Same palette as the landing page (docs/index.html).
const light = {
  bg: '#EEF2F0',
  surface: '#F8FAF9',
  ink: '#0F2327',
  muted: '#4A5F62',
  rule: '#CBD6D3',
  accent: '#176A6F',
  accentSoft: '#D5E6E4',
  lane: '#9CC5C2',
  signal: '#B0621C',
  signalSoft: '#F2E3D2',
  good: '#176A6F',
  bad: '#B3261E',
  badSoft: '#F6DEDC',
}

const dark: typeof light = {
  bg: '#0B1517',
  surface: '#112126',
  ink: '#DDE8E6',
  muted: '#93A8A7',
  rule: '#23383C',
  accent: '#5CB6B2',
  accentSoft: '#16363A',
  lane: '#2C5558',
  signal: '#E3A15C',
  signalSoft: '#3A2A18',
  good: '#5CB6B2',
  bad: '#F2B8B5',
  badSoft: '#3B1F1D',
}

export type Colors = typeof light

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light
}

export const mono = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace',
})
