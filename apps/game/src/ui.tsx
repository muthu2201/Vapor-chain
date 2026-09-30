// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 VaporChain / muthu2201
// Provenance: VAPOR-6eabb1be532bdef4

import { ReactNode } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { mono, useColors } from './theme'

export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const c = useColors()
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={s.column}>{children}</View>
      </ScrollView>
      {footer ? <View style={[s.footer, { borderTopColor: c.rule, backgroundColor: c.bg }]}><View style={s.column}>{footer}</View></View> : null}
    </SafeAreaView>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  const c = useColors()
  return <Text style={[s.eyebrow, { color: c.muted }]}>{children}</Text>
}

export function H1({ children }: { children: ReactNode }) {
  const c = useColors()
  return <Text accessibilityRole="header" style={[s.h1, { color: c.ink }]}>{children}</Text>
}

export function H2({ children, style }: { children: ReactNode; style?: TextStyle }) {
  const c = useColors()
  return <Text accessibilityRole="header" style={[s.h2, { color: c.ink }, style]}>{children}</Text>
}

export function P({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: TextStyle }) {
  const c = useColors()
  return <Text style={[s.p, { color: muted ? c.muted : c.ink }, style]}>{children}</Text>
}

export function Mono({ children, style }: { children: ReactNode; style?: TextStyle }) {
  const c = useColors()
  return <Text style={[s.mono, { color: c.muted }, style]}>{children}</Text>
}

export function Card({ children, tone, style }: { children: ReactNode; tone?: 'good' | 'bad' | 'note'; style?: ViewStyle }) {
  const c = useColors()
  const border = tone === 'good' ? c.good : tone === 'bad' ? c.bad : tone === 'note' ? c.signal : c.rule
  const bg = tone === 'bad' ? c.badSoft : tone === 'note' ? c.signalSoft : c.surface
  return <View style={[s.card, { borderColor: border, backgroundColor: bg }, style]}>{children}</View>
}

export function Button({ label, onPress, kind = 'primary', disabled, style }: {
  label: string; onPress: () => void; kind?: 'primary' | 'ghost'; disabled?: boolean; style?: ViewStyle
}) {
  const c = useColors()
  const primary = kind === 'primary'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        { borderColor: primary ? c.ink : c.rule, backgroundColor: primary ? c.ink : 'transparent', opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      <Text style={[s.btnText, { color: primary ? c.bg : c.ink }]}>{label}</Text>
    </Pressable>
  )
}

export function CodeLink({ label, url }: { label: string; url: string }) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL(url)} style={s.link}>
      <Text style={[s.linkText, { color: c.accent }]}>{label} →</Text>
    </Pressable>
  )
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.row, style]}>{children}</View>
}

export const s = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 },
  column: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 14 },
  footer: { borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 10 },
  eyebrow: { fontFamily: mono, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  h1: { fontSize: 30, lineHeight: 34, fontWeight: '800', letterSpacing: -0.5 },
  h2: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
  p: { fontSize: 16, lineHeight: 23 },
  mono: { fontFamily: mono, fontSize: 13 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  btn: { minHeight: 48, borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 16, fontWeight: '700' },
  link: { paddingVertical: 6 },
  linkText: { fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
})
