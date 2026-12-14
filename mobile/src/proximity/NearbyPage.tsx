import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Screen, SectionTitle } from '@/ui/Screen';
import { color, font, space } from '@/theme';

export function NearbyPage({ section, children, footer, tab }: {
  section: string; children: ReactNode; footer: ReactNode; tab?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return <Screen>
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <SectionTitle>{section}</SectionTitle>
      <View style={s.content}>{children}</View>
    </ScrollView>
    <View style={[s.footer, { paddingBottom: tab ? space.sm : Math.max(space.sm, insets.bottom) }]}>{footer}</View>
  </Screen>;
}
export function Row({ label, value }: { label: string; value: string }) {
  return <View style={s.row}><Text style={s.caption}>{label}</Text><Text style={s.value}>{value}</Text></View>;
}
export const s = StyleSheet.create({
  content: { padding: space.lg, gap: space.md },
  footer: { flexDirection: 'row', gap: space.sm, padding: space.md, backgroundColor: color.topRail,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md,
    paddingVertical: space.sm, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  value: { flexShrink: 1, textAlign: 'right', fontWeight: '700', color: color.paper, fontSize: font.body },
  caption: { color: color.mutedText, fontSize: font.secondary },
  title: { color: color.paper, fontWeight: '800', fontSize: font.title },
  name: { color: color.paper, fontWeight: '700', fontSize: font.body },
  accent: { color: color.shared, fontWeight: '700', fontSize: font.body },
  note: { backgroundColor: color.panel, color: color.paper, padding: space.md, borderLeftWidth: 3, borderColor: color.shared },
  panel: { backgroundColor: color.panel, gap: space.sm, padding: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
