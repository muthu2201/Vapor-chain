// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 VaporChain / muthu2201
// Provenance: VAPOR-6eabb1be532bdef4

import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { code, facts } from '../facts'
import { mono, useColors } from '../theme'
import { Button, Card, CodeLink, Eyebrow, H1, Mono, P, Row, Screen } from '../ui'

interface Tx { from: string; gwei: number; label: string }

// Prices in gwei. The floor is 1 gwei; the real spam test sent 1 wei (1e-9 gwei).
const QUEUE: Tx[] = [
  { from: 'alice.app', gwei: 1.2, label: '1.2 gwei' },
  { from: 'bot-7f2c', gwei: 1e-9, label: '1 wei' },
  { from: 'shop.checkout', gwei: 2, label: '2 gwei' },
  { from: 'bot-19aa', gwei: 0.5, label: '0.5 gwei' },
  { from: 'bot-c3d1', gwei: 0.99, label: '0.99 gwei' },
  { from: 'ravi.wallet', gwei: 1, label: '1 gwei' },
  { from: 'bot-0b77', gwei: 0.1, label: '0.1 gwei' },
  { from: 'game.moves', gwei: 4, label: '4 gwei' },
  { from: 'bot-5e40', gwei: 0, label: '0 gwei' },
  { from: 'mei.wallet', gwei: 1.5, label: '1.5 gwei' },
  { from: 'bot-a8f3', gwei: 0.9, label: '0.9 gwei' },
  { from: 'bot-2d6e', gwei: 1e-6, label: '0.000001 gwei' },
  { from: 'tickets.app', gwei: 10, label: '10 gwei' },
  { from: 'bot-e1c9', gwei: 0.999, label: '0.999 gwei' },
  { from: 'omar.wallet', gwei: 1, label: '1.000 gwei' },
  { from: 'bot-44b2', gwei: 0.25, label: '0.25 gwei' },
  { from: 'payroll.app', gwei: 3, label: '3 gwei' },
  { from: 'bot-9c0d', gwei: 1e-9, label: '1 wei' },
  { from: 'sam.wallet', gwei: 1.01, label: '1.01 gwei' },
  { from: 'bot-f7a5', gwei: 0.75, label: '0.75 gwei' },
]
const SECONDS = 30
const PASS = 16

type Phase = 'intro' | 'play' | 'result' | 'done'

export default function SpamWave({ onDone, onExit }: { onDone: () => void; onExit: () => void }) {
  const c = useColors()
  const [phase, setPhase] = useState<Phase>('intro')
  const [i, setI] = useState(0)
  const [right, setRight] = useState(0)
  const [left, setLeft] = useState(SECONDS * 1000)
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null)
  const started = useRef(0)

  useEffect(() => {
    if (phase !== 'play') return
    const t = setInterval(() => {
      const rest = SECONDS * 1000 - (Date.now() - started.current)
      if (rest <= 0) { setLeft(0); setPhase('result') } else setLeft(rest)
    }, 100)
    return () => clearInterval(t)
  }, [phase])

  function start() { setI(0); setRight(0); setFlash(null); setLeft(SECONDS * 1000); started.current = Date.now(); setPhase('play') }

  function answer(letIn: boolean) {
    const tx = QUEUE[i]
    const valid = tx.gwei >= facts.floorGwei
    const ok = letIn === valid
    if (ok) setRight((r) => r + 1)
    setFlash({ ok, text: valid ? `${tx.label} pays the floor` : `${tx.label} is below the ${facts.floorGwei} gwei floor` })
    if (i + 1 >= QUEUE.length) setPhase('result')
    else setI(i + 1)
  }

  if (phase === 'done') {
    return (
      <Screen footer={<Row><Button label="Next level" onPress={onDone} style={{ flex: 1 }} /><Button label="Menu" kind="ghost" onPress={onExit} /></Row>}>
        <Eyebrow>Level 2 complete</Eyebrow>
        <H1>The real chain does this automatically</H1>
        <P>Every transaction on VaporChain must pay at least {facts.floorGwei} gwei per unit of gas. That floor is written into the chain’s genesis, so nodes turn away anything cheaper before it ever reaches a block.</P>
        <P>A zero-fee chain can be flooded for free. A floor makes spam cost real money, while a normal token transfer still costs about $0.0017.</P>
        <Card tone="good">
          <Mono>Measured on 4 validators across 4 continents</Mono>
          <P><Text style={{ fontWeight: '800' }}>{facts.spamRejected}</Text> below-floor spam transactions got in.</P>
        </Card>
        <CodeLink label="See the real floor: chain/app/genesis.go" url={code.floor} />
      </Screen>
    )
  }

  if (phase === 'intro' || phase === 'result') {
    const passed = phase === 'result' && right >= PASS
    return (
      <Screen footer={
        passed ? <Button label="See what it means" onPress={() => setPhase('done')} />
          : <Button label={phase === 'result' ? 'Try again' : 'Start (30 seconds)'} onPress={start} />
      }>
        <Row style={{ justifyContent: 'space-between' }}>
          <Eyebrow>Level 2 · Spam Wave</Eyebrow>
          <Pressable accessibilityRole="button" onPress={onExit}><Mono>Menu</Mono></Pressable>
        </Row>
        <H1>You are the fee floor</H1>
        {phase === 'intro' ? (
          <>
            <P>A bot is flooding the network with cheap transactions to clog it. Every transaction must pay at least <Text style={{ fontWeight: '800' }}>{facts.floorGwei} gwei</Text> per unit of gas.</P>
            <P>Let paying transactions in. Bounce everything below the floor. {QUEUE.length} transactions, {SECONDS} seconds.</P>
            <Card tone="note"><P>Careful: 0.99 gwei is still below the floor.</P></Card>
          </>
        ) : (
          <Card tone={passed ? 'good' : 'bad'}>
            <Text style={[st.score, { color: c.ink }]}>{right} / {QUEUE.length}</Text>
            <P>{passed ? 'Spam wave stopped.' : left === 0 ? `Time ran out. You need ${PASS} right.` : `You need ${PASS} right. Spam slipped through or real users got bounced.`}</P>
          </Card>
        )}
      </Screen>
    )
  }

  const tx = QUEUE[i]
  return (
    <Screen footer={
      <Row>
        <Button label="Bounce" kind="ghost" onPress={() => answer(false)} style={{ flex: 1 }} />
        <Button label="Let in" onPress={() => answer(true)} style={{ flex: 1 }} />
      </Row>
    }>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>Level 2 · transaction {i + 1} of {QUEUE.length}</Eyebrow>
        <Mono style={{ color: left < 8000 ? c.bad : c.muted }}>{Math.ceil(left / 1000)}s</Mono>
      </Row>
      <View style={[st.timer, { backgroundColor: c.rule }]}>
        <View style={{ width: `${(left / (SECONDS * 1000)) * 100}%`, height: '100%', backgroundColor: left < 8000 ? c.bad : c.accent }} />
      </View>
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <Mono>from {tx.from}</Mono>
        <Text style={[st.price, { color: c.ink }]} accessibilityLabel={`Pays ${tx.label} per gas`}>{tx.label}</Text>
        <Mono>per unit of gas · floor {facts.floorGwei} gwei</Mono>
      </Card>
      {flash ? (
        <Text style={[st.flash, { color: flash.ok ? c.good : c.bad }]}>Last one {flash.ok ? '✓ right' : '✗ wrong'}: {flash.text} · score {right}</Text>
      ) : <Text style={[st.flash, { color: c.muted }]}>Score: {right}</Text>}
    </Screen>
  )
}

const st = StyleSheet.create({
  score: { fontSize: 40, fontWeight: '800' },
  timer: { height: 6, borderRadius: 3, overflow: 'hidden' },
  price: { fontSize: 44, fontWeight: '800', fontFamily: mono, marginVertical: 8 },
  flash: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
})
