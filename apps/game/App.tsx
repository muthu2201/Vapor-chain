// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 VaporChain / muthu2201
// Provenance: VAPOR-6eabb1be532bdef4

import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { Linking, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { GOOD_FIRST_ISSUES, PLAY_URL, REPO } from './src/facts'
import BlockBuilder from './src/levels/BlockBuilder'
import FakeAppFarmer from './src/levels/FakeAppFarmer'
import SpamWave from './src/levels/SpamWave'
import { mono, useColors } from './src/theme'
import { Button, Card, CodeLink, Eyebrow, H1, Mono, P, Row, Screen } from './src/ui'

type Route = 'home' | 1 | 2 | 3 | 'end'

const LEVELS = [
  { n: 1 as const, title: 'Block Builder', blurb: 'Fill a block without letting free gas take more than half.', mins: 2 },
  { n: 2 as const, title: 'Spam Wave', blurb: 'Be the fee floor. Bounce the bots, let real users in.', mins: 1 },
  { n: 3 as const, title: 'Fake App Farmer', blurb: 'Play the attacker. Try to steal free gas, old rules and new.', mins: 2 },
]
const SOON = [
  { title: 'Chain Halt', blurb: 'Two rulebooks, one stuck chain. Get blocks moving again.' },
  { title: 'Four Continents', blurb: 'Place validators around the world and watch block time change.' },
]

export default function App() {
  return (
    <SafeAreaProvider>
      <Game />
    </SafeAreaProvider>
  )
}

function Game() {
  const c = useColors()
  const [screen, setScreen] = useState<Route>('home')
  const [done, setDone] = useState<number[]>([])

  const finish = (n: 1 | 2 | 3) => {
    const next = done.includes(n) ? done : [...done, n]
    setDone(next)
    setScreen(n < 3 ? ((n + 1) as 2 | 3) : 'end')
  }
  const home = () => setScreen('home')

  let body
  if (screen === 1) body = <BlockBuilder onDone={() => finish(1)} onExit={home} />
  else if (screen === 2) body = <SpamWave onDone={() => finish(2)} onExit={home} />
  else if (screen === 3) body = <FakeAppFarmer onDone={() => finish(3)} onExit={home} />
  else if (screen === 'end') body = <End onHome={home} />
  else {
    body = (
      <Screen footer={<Button label={done.length === 0 ? 'Start level 1' : done.length < 3 ? `Continue: level ${Math.min(3, Math.max(...done) + 1)}` : 'Play again from level 1'} onPress={() => setScreen(done.length === 0 || done.length >= 3 ? 1 : ((Math.max(...done) + 1) as 1 | 2 | 3))} />}>
        <Text style={[st.brand, { color: c.ink }]}>Vapor<Text style={{ color: c.accent }}>Chain</Text> Simulator</Text>
        <H1>Run the chain. Try to break it.</H1>
        <P muted>Three short levels, each built on one real rule from VaporChain, with the real numbers from our tests. About 5 minutes. Nothing here has any value.</P>
        {LEVELS.map((l) => {
          const ok = done.includes(l.n)
          return (
            <Pressable key={l.n} accessibilityRole="button" onPress={() => setScreen(l.n)} style={({ pressed }) => [st.level, { borderColor: ok ? c.accent : c.rule, backgroundColor: c.surface, opacity: pressed ? 0.85 : 1 }]}>
              <Text style={[st.num, { color: ok ? c.bg : c.accent, backgroundColor: ok ? c.accent : c.accentSoft }]}>{ok ? '✓' : l.n}</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.ink, fontSize: 17, fontWeight: '700' }}>{l.title}</Text>
                <Text style={{ color: c.muted, fontSize: 14, lineHeight: 19 }}>{l.blurb}</Text>
              </View>
              <Mono>{l.mins} min</Mono>
            </Pressable>
          )
        })}
        {SOON.map((l) => (
          <View key={l.title} style={[st.level, { borderColor: c.rule, borderStyle: 'dashed', opacity: 0.7 }]}>
            <Text style={[st.num, { color: c.muted, backgroundColor: c.bg }]}>·</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: c.ink, fontSize: 17, fontWeight: '700' }}>{l.title}</Text>
              <Text style={{ color: c.muted, fontSize: 14, lineHeight: 19 }}>{l.blurb}</Text>
            </View>
            <Mono>soon</Mono>
          </View>
        ))}
        <Card tone="note">
          <P style={{ fontSize: 14 }}>A simplified simulation. Nothing in this game has any value: no tokens, no points to cash out, no wallet. VaporChain itself hasn’t been audited yet and has no mainnet.</P>
        </Card>
        <CodeLink label="The real code on GitHub" url={REPO} />
      </Screen>
    )
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style="auto" />
      {body}
    </View>
  )
}

function End({ onHome }: { onHome: () => void }) {
  const [shareNote, setShareNote] = useState('')
  const share = async () => {
    const message = `I tried to steal VaporChain’s free gas and couldn’t. Try it: ${PLAY_URL}`
    try {
      if (Platform.OS === 'web') {
        const nav = globalThis.navigator as Navigator | undefined
        if (nav?.share) { await nav.share({ text: message }); return }
        if (nav?.clipboard) { await nav.clipboard.writeText(message); setShareNote('Copied to your clipboard.'); return }
        setShareNote(message)
        return
      }
      await Share.share({ message })
    } catch {
      setShareNote(message)
    }
  }
  return (
    <Screen footer={<Row><Button label="Share" onPress={share} style={{ flex: 1 }} /><Button label="Menu" kind="ghost" onPress={onHome} /></Row>}>
      <Eyebrow>All 3 levels done</Eyebrow>
      <H1>You’ve run the three rules that keep free gas fair</H1>
      <P>A cap on free gas in every block. A fee floor against spam. Free gas bought with locked capital, so fake apps gain nothing. Every one of them runs in VaporChain’s code today.</P>
      {shareNote ? <Card><Mono>{shareNote}</Mono></Card> : null}
      <Card>
        <P>VaporChain is open source and looking for people to review it, test it and build on it. Starter issues explain exactly what to change and how to test it.</P>
        <Row>
          <Button label="Pick a starter issue" kind="ghost" onPress={() => Linking.openURL(GOOD_FIRST_ISSUES)} style={{ flexGrow: 1 }} />
        </Row>
      </Card>
      <CodeLink label="Read the code" url={REPO} />
    </Screen>
  )
}

const st = StyleSheet.create({
  brand: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2, fontFamily: undefined },
  level: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  num: { width: 34, height: 34, borderRadius: 17, textAlign: 'center', lineHeight: 34, fontWeight: '800', fontSize: 16, overflow: 'hidden', fontFamily: mono },
})
