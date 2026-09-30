// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 VaporChain / muthu2201
// Provenance: VAPOR-6eabb1be532bdef4

import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { code, facts } from '../facts'
import { mono, useColors } from '../theme'
import { Button, Card, CodeLink, Eyebrow, H1, H2, Mono, P, Row, Screen } from '../ui'

export const fmt = (n: number, digits = 0) => {
  const [int, dec] = Math.abs(n).toFixed(digits).split('.')
  const withCommas = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return (n < 0 ? '-' : '') + withCommas + (dec ? '.' + dec : '')
}
const gasText = (g: number) => (g >= 1e12 ? `${fmt(g / 1e12, 3)} trillion` : g >= 1e9 ? `${fmt(g / 1e9, 2)} billion` : g >= 1e6 ? `${fmt(g / 1e6, 1)} million` : fmt(g))

// Old rules (finding F-1, measured on the localnet): 60-block epochs, 50% of 40M gas per block is the free lane.
const OLD_LANE = facts.v1EpochBlocks * ((facts.blockGasM * 1e6) / 2) // 1.2 billion gas
// New rules: a production epoch is 86,400 blocks.
const NEW_LANE = facts.prodEpochBlocks * ((facts.blockGasM * 1e6) / 2) // 1.728 trillion gas
const BUDGET = 10_000

type Part = 'old' | 'new' | 'done'

export default function FakeAppFarmer({ onDone, onExit }: { onDone: () => void; onExit: () => void }) {
  const c = useColors()
  const [part, setPart] = useState<Part>('old')
  const [apps, setApps] = useState(0)
  // new-rules tricks
  const [split, setSplit] = useState(1)
  const [empty, setEmpty] = useState(0)
  const [fees, setFees] = useState(0)
  const [tried, setTried] = useState({ split: false, empty: false, fees: false })

  const header = (label: string) => (
    <Row style={{ justifyContent: 'space-between' }}>
      <Eyebrow>{label}</Eyebrow>
      <Pressable accessibilityRole="button" onPress={onExit}><Mono>Menu</Mono></Pressable>
    </Row>
  )

  if (part === 'old') {
    const gas = apps * facts.v1FreeGasPerApp
    const fill = Math.min(1, gas / OLD_LANE)
    const cost = apps * facts.v1RegistrationUsd
    const won = fill >= 1
    const add = (n: number) => setApps((a) => Math.min(a + n, 1000))
    return (
      <Screen footer={won ? <Button label="Now try the fixed rules" onPress={() => setPart('new')} /> : (
        <Row>
          <Button label="+1 app" kind="ghost" onPress={() => add(1)} style={{ flex: 1 }} />
          <Button label="+10" kind="ghost" onPress={() => add(10)} style={{ flex: 1 }} />
          <Button label="+100 apps" onPress={() => add(100)} style={{ flex: 1.3 }} />
        </Row>
      )}>
        {header('Level 3 · Fake App Farmer · part 1 of 2')}
        <H1>Steal the free gas</H1>
        <P>You’re the attacker. Under VaporChain’s old rules, every registered app got <Text style={{ fontWeight: '800' }}>{gasText(facts.v1FreeGasPerApp)} free gas</Text> per epoch, paid for by the network. Registering an app cost <Text style={{ fontWeight: '800' }}>$0.01</Text>.</P>
        <P muted>Goal: register enough fake apps to use up the whole free half of every block for an epoch ({facts.v1EpochBlocks} blocks on our test network, {gasText(OLD_LANE)} gas).</P>
        <Card tone={won ? 'bad' : undefined}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Stat label="Fake apps" value={fmt(apps)} />
            <Stat label="You paid" value={`$${fmt(cost, 2)}`} />
            <Stat label="Free lane used" value={`${Math.round(fill * 100)}%`} />
          </Row>
          <Bar fraction={fill} color={won ? c.bad : c.lane} />
          <Mono>{gasText(gas)} free gas per epoch</Mono>
        </Card>
        {won ? (
          <Card tone="note">
            <H2>You drained the free lane for ${fmt(cost, 2)}</H2>
            <P>We found this exact hole in our own tests and called it F-1: about 600 fake apps, about $6, and nobody else gets free gas. The fix took two tries.</P>
            <CodeLink label="Read finding F-1" url={code.f1} />
          </Card>
        ) : null}
      </Screen>
    )
  }

  if (part === 'new') {
    const honest = (BUDGET - facts.registrationUsd) * facts.gasPerBondedUsdc // one app: register once, bond the rest
    const splitBond = Math.max(0, BUDGET - split * facts.registrationUsd)
    const splitGas = splitBond * facts.gasPerBondedUsdc
    const emptyCost = empty * facts.registrationUsd
    const back = fees * facts.appShare
    const gasWorth = fees * facts.maxQuotaValuePerFeeDollar
    const loss = fees - back - gasWorth
    const all = tried.split && tried.empty && tried.fees
    const bondToFill = NEW_LANE / facts.gasPerBondedUsdc
    return (
      <Screen footer={<Button label={all ? 'I can’t beat it. Finish level' : `Try all 3 tricks (${[tried.split, tried.empty, tried.fees].filter(Boolean).length}/3)`} onPress={() => setPart('done')} disabled={!all} />}>
        {header('Level 3 · Fake App Farmer · part 2 of 2')}
        <H1>Now beat the fix</H1>
        <P>Today, free gas comes only from USDC you lock (bond) behind your app: <Text style={{ fontWeight: '800' }}>{fmt(facts.gasPerBondedUsdc)} gas per bonded USDC</Text>, every epoch. You get the USDC back {facts.unbondingDays} days after you unbond. Registering an app costs ${facts.registrationUsd} and gives no gas at all.</P>
        <Card tone="note">
          <P>You have <Text style={{ fontWeight: '800' }}>${fmt(BUDGET)}</Text> of pretend money. An honest app registers once (${facts.registrationUsd}) and bonds the rest: <Text style={{ fontWeight: '800' }}>{gasText(honest)} gas</Text> per epoch.</P>
          <P>Goal: get more free gas than that.</P>
        </Card>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}><H2>1. Split the bond</H2>{tried.split ? <Done /> : null}</Row>
          <P muted>Spread your ${fmt(BUDGET)} across many fake apps.</P>
          <Stepper value={split} min={1} max={100} steps={[-10, -1, 1, 10]} onChange={(v) => { setSplit(v); if (v >= 2) setTried((t) => ({ ...t, split: true })) }} unit="apps" />
          <Mono>Bond left after ${fmt(split * facts.registrationUsd)} of registrations: ${fmt(splitBond)} → {gasText(splitGas)} gas</Mono>
          <Verdict ok={splitGas <= honest} text={splitGas < honest ? `${gasText(honest - splitGas)} gas LESS than the honest app` : 'Exactly the same as the honest app'} />
        </Card>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}><H2>2. Register empty apps</H2>{tried.empty ? <Done /> : null}</Row>
          <P muted>Maybe lots of apps with nothing bonded still get something?</P>
          <Row>
            <Button label="Register 100 empty apps" kind="ghost" onPress={() => { setEmpty((e) => e + 100); setTried((t) => ({ ...t, empty: true })) }} style={{ flexGrow: 1 }} />
          </Row>
          <Mono>{fmt(empty)} empty apps · you paid ${fmt(emptyCost)} · free gas: 0</Mono>
          {empty > 0 ? <Verdict ok text={`$${fmt(emptyCost)} spent for nothing. Registration only exists to keep out spam.`} /> : null}
        </Card>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}><H2>3. Pay fees to yourself</H2>{tried.fees ? <Done /> : null}</Row>
          <P muted>Apps also earn gas from the fees their users pay. So run fake payments through your own app.</P>
          <Stepper value={fees} min={0} max={BUDGET} steps={[-1000, 1000]} onChange={(v) => { setFees(v); if (v > 0) setTried((t) => ({ ...t, fees: true })) }} unit="$ in fees" />
          {fees > 0 ? (
            <>
              <Mono>You get back ${fmt(back)} (your app’s 50% of the fee) + free gas worth at most ${fmt(gasWorth)}</Mono>
              <Verdict ok text={`You lose at least $${fmt(loss)}. Every $1 of fees returns at most $0.90.`} />
            </>
          ) : null}
        </Card>

        <Card>
          <Mono>How much would it take to use up the free lane now?</Mono>
          <P>A real epoch is {fmt(facts.prodEpochBlocks)} blocks, so the free lane holds {gasText(NEW_LANE)} gas. Filling it would mean locking about <Text style={{ fontWeight: '800' }}>${fmt(bondToFill / 1e6)} million</Text>, and you’d only get it back {facts.unbondingDays} days after you stop.</P>
        </Card>
      </Screen>
    )
  }

  return (
    <Screen footer={<Row><Button label="Finish" onPress={onDone} style={{ flex: 1 }} /><Button label="Menu" kind="ghost" onPress={onExit} /></Row>}>
      <Eyebrow>Level 3 complete</Eyebrow>
      <H1>Faking it pays nothing</H1>
      <P>Free gas grows in a straight line with the money an app puts at stake. Split it across 100 fake apps and you get the same gas, minus the fees. There’s no committee deciding who is “real”, no KYC and no face scans. The math does the job.</P>
      <P>You played the attacker against both versions. The first one is a real bug we found in our own tests; the second is the fix that’s in the code now.</P>
      <CodeLink label="See the real rule: BaseQuota in keeper.go" url={code.quota} />
      <CodeLink label="Why capital, not identity" url={code.sybil} />
    </Screen>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  const c = useColors()
  return (
    <View style={{ minWidth: 90 }}>
      <Text style={{ color: c.muted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: c.ink, fontSize: 20, fontWeight: '800', fontFamily: mono }}>{value}</Text>
    </View>
  )
}

function Bar({ fraction, color }: { fraction: number; color: string }) {
  const c = useColors()
  return (
    <View style={[st.bar, { borderColor: c.rule, backgroundColor: c.bg }]}>
      <View style={{ width: `${Math.min(100, fraction * 100)}%`, height: '100%', backgroundColor: color }} />
    </View>
  )
}

function Stepper({ value, min, max, steps, onChange, unit }: {
  value: number; min: number; max: number; steps: number[]; onChange: (v: number) => void; unit: string
}) {
  const c = useColors()
  const clamp = (v: number) => Math.max(min, Math.min(max, v))
  return (
    <Row>
      {steps.filter((d) => d < 0).map((d) => (
        <Pressable key={d} accessibilityRole="button" accessibilityLabel={`${d} ${unit}`} onPress={() => onChange(clamp(value + d))} style={[st.step, { borderColor: c.rule }]}>
          <Text style={{ color: c.ink, fontWeight: '700' }}>{fmt(d)}</Text>
        </Pressable>
      ))}
      <Text style={{ color: c.ink, fontFamily: mono, fontSize: 18, fontWeight: '800', minWidth: 90, textAlign: 'center' }}>{fmt(value)} <Text style={{ fontSize: 12, color: c.muted }}>{unit}</Text></Text>
      {steps.filter((d) => d > 0).map((d) => (
        <Pressable key={d} accessibilityRole="button" accessibilityLabel={`+${d} ${unit}`} onPress={() => onChange(clamp(value + d))} style={[st.step, { borderColor: c.rule }]}>
          <Text style={{ color: c.ink, fontWeight: '700' }}>+{fmt(d)}</Text>
        </Pressable>
      ))}
    </Row>
  )
}

function Verdict({ ok, text }: { ok: boolean; text: string }) {
  const c = useColors()
  return <Text style={{ color: ok ? c.good : c.bad, fontWeight: '700', fontSize: 15 }}>{ok ? 'No gain: ' : ''}{text}</Text>
}

function Done() {
  const c = useColors()
  return <Text style={{ color: c.good, fontWeight: '800' }}>✓ tried</Text>
}

const st = StyleSheet.create({
  bar: { height: 22, borderWidth: 1, borderRadius: 6, overflow: 'hidden' },
  step: { borderWidth: 1.5, borderRadius: 8, minWidth: 48, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
})
