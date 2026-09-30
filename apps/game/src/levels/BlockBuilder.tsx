// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 VaporChain / muthu2201
// Provenance: VAPOR-6eabb1be532bdef4

import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { code, facts } from '../facts'
import { mono, useColors } from '../theme'
import { Button, Card, CodeLink, Eyebrow, H1, H2, Mono, P, Row, Screen } from '../ui'

type Kind = 'free' | 'paid'
interface Batch { id: string; kind: Kind; gas: number; what: string; perTx: number }

// Per-transaction gas from the benchmarks: Settle pay ~125k, ERC-20 transfer ~60k, native transfer 21k.
const CHECKOUT = { what: 'free checkouts', perTx: 125_000 }
const USDC = { what: 'USDC transfers', perTx: 60_000 }
const SEND = { what: 'transfers', perTx: 21_000 }
const b = (id: string, kind: Kind, gas: number, t: { what: string; perTx: number }): Batch => ({ id, kind, gas, ...t })

// Hand-made so every round has a valid block that is at least 75% full.
const ROUNDS: { title: string; hint: string; batches: Batch[] }[] = [
  {
    title: 'A quiet block',
    hint: 'Fill the block, but keep free (sponsored) gas at or under half of it.',
    batches: [b('a', 'free', 8, CHECKOUT), b('b', 'paid', 7, USDC), b('c', 'free', 6, CHECKOUT), b('d', 'paid', 6, SEND),
      b('e', 'free', 5, CHECKOUT), b('f', 'paid', 5, USDC), b('g', 'paid', 4, SEND), b('h', 'free', 3, CHECKOUT)],
  },
  {
    title: 'Everyone wants free gas',
    hint: 'Most of the queue is sponsored. You can’t take it all.',
    batches: [b('a', 'free', 9, CHECKOUT), b('b', 'free', 8, CHECKOUT), b('c', 'paid', 5, USDC), b('d', 'free', 7, CHECKOUT),
      b('e', 'paid', 4, SEND), b('f', 'free', 6, CHECKOUT), b('g', 'paid', 3, USDC), b('h', 'free', 2, CHECKOUT)],
  },
  {
    title: 'Rush hour',
    hint: 'A full block with the cap exactly respected is possible. Find it.',
    batches: [b('a', 'free', 10, CHECKOUT), b('b', 'paid', 9, USDC), b('c', 'free', 9, CHECKOUT), b('d', 'paid', 8, SEND),
      b('e', 'free', 8, CHECKOUT), b('f', 'paid', 6, USDC), b('g', 'free', 5, CHECKOUT), b('h', 'paid', 4, SEND), b('i', 'free', 3, CHECKOUT)],
  },
]

const CAP = (facts.blockGasM * facts.sponsoredCapPct) / 100 // 20M
const MIN_FILL = 30 // 75% of 40M
const VALIDATORS = ['You', 'Mumbai', 'Singapore', 'Frankfurt']

type Phase = 'build' | 'voting' | 'rejected' | 'thin' | 'accepted'

export default function BlockBuilder({ onDone, onExit }: { onDone: () => void; onExit: () => void }) {
  const c = useColors()
  const [round, setRound] = useState(0)
  const [picked, setPicked] = useState<string[]>([])
  const [phase, setPhase] = useState<Phase>('build')
  const [votes, setVotes] = useState(0)
  const [note, setNote] = useState('')
  const [finished, setFinished] = useState(false)

  const r = ROUNDS[round]
  const chosen = useMemo(() => r.batches.filter((x) => picked.includes(x.id)), [r, picked])
  const total = chosen.reduce((a, x) => a + x.gas, 0)
  const free = chosen.filter((x) => x.kind === 'free').reduce((a, x) => a + x.gas, 0)
  const overCap = free > CAP

  useEffect(() => {
    if (phase !== 'voting') return
    if (votes >= VALIDATORS.length) {
      setPhase(overCap ? 'rejected' : total < MIN_FILL ? 'thin' : 'accepted')
      return
    }
    const t = setTimeout(() => setVotes((v) => v + 1), 380)
    return () => clearTimeout(t)
  }, [phase, votes, overCap, total])

  function toggle(x: Batch) {
    if (phase !== 'build') return
    if (picked.includes(x.id)) { setPicked(picked.filter((id) => id !== x.id)); setNote(''); return }
    if (total + x.gas > facts.blockGasM) { setNote(`That won’t fit. A block holds ${facts.blockGasM}M gas.`); return }
    setPicked([...picked, x.id]); setNote('')
  }
  function propose() { setVotes(0); setPhase('voting'); setNote('') }
  function retry() { setPhase('build') }
  function next() {
    if (round + 1 < ROUNDS.length) { setRound(round + 1); setPicked([]); setPhase('build') }
    else setFinished(true)
  }

  if (finished) {
    return (
      <Screen footer={<Row><Button label="Next level" onPress={onDone} style={{ flex: 1 }} /><Button label="Menu" kind="ghost" onPress={onExit} /></Row>}>
        <Eyebrow>Level 1 complete</Eyebrow>
        <H1>You just enforced a consensus rule</H1>
        <P>On VaporChain, apps can pay their users’ gas. That’s what makes checkout free. But free transactions may use at most half of any block, so they can never crowd out people who pay.</P>
        <P>You checked it by hand. On the real chain, every validator checks it before voting, and rejects any block that breaks it.</P>
        <Card tone="good">
          <Mono>Measured on 4 validators across 4 continents</Mono>
          <P>The highest sponsored share of any block was <Text style={{ fontWeight: '800' }}>{facts.laneMaxMeasured}</Text>, across {facts.sponsoredTxsMeasured} sponsored transactions.</P>
        </Card>
        <CodeLink label="See the real rule: chain/lane/lane.go" url={code.lane} />
        <CodeLink label="See the benchmark" url={code.results} />
      </Screen>
    )
  }

  const busy = phase !== 'build'
  return (
    <Screen
      footer={
        phase === 'build' ? (
          <Button label={total === 0 ? 'Tap batches to add them' : `Propose block (${total}M gas)`} onPress={propose} disabled={total === 0} />
        ) : phase === 'voting' ? (
          <Button label="Validators are voting…" onPress={() => {}} disabled />
        ) : phase === 'accepted' ? (
          <Button label={round + 1 < ROUNDS.length ? 'Next round' : 'Finish level'} onPress={next} />
        ) : (
          <Button label="Change your block" onPress={retry} />
        )
      }
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>Level 1 · Block Builder · round {round + 1} of {ROUNDS.length}</Eyebrow>
        <Pressable accessibilityRole="button" onPress={onExit}><Mono>Menu</Mono></Pressable>
      </Row>
      <H1>{r.title}</H1>
      <P muted>{r.hint}</P>

      <Card>
        <Meter label="Block" value={total} max={facts.blockGasM} marks={[{ at: MIN_FILL, text: '75%' }]} segments={chosen.map((x) => ({ gas: x.gas, color: x.kind === 'free' ? c.lane : c.accent }))} />
        <Meter label="Free gas" value={free} max={CAP} over={overCap} segments={[{ gas: Math.min(free, CAP), color: overCap ? c.bad : c.lane }]} />
        {note ? <Text style={[st.note, { color: c.signal }]}>{note}</Text> : null}
      </Card>

      {phase !== 'build' ? (
        <Card tone={phase === 'rejected' ? 'bad' : phase === 'thin' ? 'note' : phase === 'accepted' ? 'good' : undefined}>
          <Row>
            {VALIDATORS.map((v, i) => {
              const shown = i < votes
              const ok = !overCap
              return (
                <View key={v} style={[st.vote, { borderColor: shown ? (ok ? c.good : c.bad) : c.rule }]}>
                  <Text style={[st.voteMark, { color: shown ? (ok ? c.good : c.bad) : c.muted }]}>{shown ? (ok ? '✓' : '✗') : '…'}</Text>
                  <Text style={[st.voteName, { color: c.muted }]}>{v}</Text>
                </View>
              )
            })}
          </Row>
          {phase === 'rejected' ? (
            <P>Rejected. Free gas took {Math.round((free / facts.blockGasM) * 100)}% of the block, over the {facts.sponsoredCapPct}% cap. Every validator checks this before voting, so the block never gets in.</P>
          ) : phase === 'thin' ? (
            <P>Accepted, but the block is only {Math.round((total / facts.blockGasM) * 100)}% full, so people waited for nothing. Fill at least 75%.</P>
          ) : phase === 'accepted' ? (
            <P>Accepted by all 4 validators: {Math.round((total / facts.blockGasM) * 100)}% full, free gas within the cap.</P>
          ) : null}
        </Card>
      ) : null}

      <H2>Waiting to get in</H2>
      <View style={st.grid}>
        {r.batches.map((x) => {
          const on = picked.includes(x.id)
          return (
            <Pressable
              key={x.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: busy }}
              accessibilityLabel={`${x.kind === 'free' ? 'Sponsored' : 'Paid'}, ${x.gas} million gas, ${x.what}${on ? ', in block' : ''}`}
              onPress={() => toggle(x)}
              style={({ pressed }) => [st.batch, {
                borderColor: on ? c.accent : c.rule,
                backgroundColor: on ? c.accentSoft : c.surface,
                opacity: busy && !on ? 0.5 : pressed ? 0.85 : 1,
              }]}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={[st.chip, { backgroundColor: x.kind === 'free' ? c.lane : c.accent, color: x.kind === 'free' ? c.ink : c.bg }]}>{x.kind === 'free' ? 'FREE' : 'PAID'}</Text>
                <Text style={{ color: on ? c.accent : c.muted, fontWeight: '800' }}>{on ? '✓' : '+'}</Text>
              </Row>
              <Text style={[st.gas, { color: c.ink }]}>{x.gas}M gas</Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>{Math.round((x.gas * 1e6) / x.perTx)} {x.what}</Text>
            </Pressable>
          )
        })}
      </View>
      <P muted style={{ fontSize: 13 }}>FREE = the app pays the user’s gas (sponsored). PAID = the sender pays.</P>
    </Screen>
  )
}

function Meter({ label, value, max, segments, marks = [], over }: {
  label: string; value: number; max: number; segments: { gas: number; color: string }[]; marks?: { at: number; text: string }[]; over?: boolean
}) {
  const c = useColors()
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: c.ink, fontWeight: '700' }}>{label}</Text>
        <Text style={{ fontFamily: mono, color: over ? c.bad : c.muted, fontSize: 13 }}>{value}M / {max}M{over ? ' · over cap' : ''}</Text>
      </Row>
      <View style={[st.bar, { borderColor: over ? c.bad : c.rule, backgroundColor: c.bg }]}>
        {segments.map((g, i) => (
          <View key={i} style={{ width: `${(g.gas / max) * 100}%`, backgroundColor: g.color, borderRightWidth: 1, borderRightColor: c.surface }} />
        ))}
        {marks.map((m) => (
          <View key={m.text} style={[st.mark, { left: `${(m.at / max) * 100}%`, borderColor: c.signal }]} />
        ))}
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  batch: { width: '47.5%', flexGrow: 1, borderWidth: 1.5, borderRadius: 12, padding: 12, gap: 4 },
  chip: { fontFamily: mono, fontSize: 11, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  gas: { fontSize: 20, fontWeight: '800' },
  bar: { height: 26, borderWidth: 1, borderRadius: 6, flexDirection: 'row', overflow: 'hidden', position: 'relative' },
  mark: { position: 'absolute', top: 0, bottom: 0, borderLeftWidth: 2, borderStyle: 'dashed' },
  vote: { borderWidth: 1.5, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 10, alignItems: 'center', minWidth: 72 },
  voteMark: { fontSize: 18, fontWeight: '800' },
  voteName: { fontSize: 12 },
  note: { fontSize: 14, fontWeight: '600' },
})
