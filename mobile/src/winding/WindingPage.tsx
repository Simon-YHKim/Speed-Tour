import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen, SectionTitle } from '@/ui/Screen';
import { findCourse } from './catalog';

export function useCourseParams() {
  const { id, direction } = useLocalSearchParams<{ id: string; direction?: string }>();
  return { course: findCourse(id), direction };
}

export function WindingPage({ section, title, children, footer }: {
  section?: string; title?: string; children: ReactNode; footer: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return <Screen winding title={title} onBack={title ? () => router.canGoBack() ? router.back() : router.replace('/explore') : undefined}>
    <ScrollView contentContainerStyle={s.scroll}>
      {section && <SectionTitle winding>{section}</SectionTitle>}
      <View style={s.content}>{children}</View>
    </ScrollView>
    <View style={[s.footer, { paddingBottom: Math.max(space.sm, insets.bottom) }]}>{footer}</View>
  </Screen>;
}

export function MissingCourse() {
  return <WindingPage section="PASS SELECT" footer={
    <ActionButton label="와인딩 목록" onPress={() => router.replace('/winding')} variant="winding" />
  }><Text style={s.title}>코스를 찾을 수 없어요</Text></WindingPage>;
}

export function Fact({ label, value, accessibilityLabel }: { label: string; value: string; accessibilityLabel?: string }) {
  return <View style={s.fact} accessible={accessibilityLabel ? true : undefined} accessibilityLabel={accessibilityLabel}>
    <Text style={s.caption}>{label}</Text>
    <Text style={s.factValue}>{value}</Text>
  </View>;
}

export function Choice({ label, accessibilityLabel = label, selected, disabled, onPress }: {
  label: string; accessibilityLabel?: string; selected: boolean; disabled?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={accessibilityLabel} accessibilityState={{ checked: selected, disabled }}
    disabled={disabled} onPress={onPress} style={[s.choice, selected && s.selected, disabled && { opacity: 0.5 }]}>
    <Text style={[s.name, selected && { color: color.ink }]}>{label}</Text>
  </Pressable>;
}

export const s = StyleSheet.create({
  scroll: { paddingBottom: space.lg },
  content: { marginHorizontal: space.md, marginTop: space.md, gap: space.md },
  footer: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.md, paddingTop: space.sm,
    borderTopWidth: 1, borderColor: color.line, backgroundColor: color.topRail },
  row: { flexDirection: 'row', gap: space.md },
  choice: { minHeight: minTarget, minWidth: minTarget, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: space.lg, borderColor: color.line, borderWidth: 1, backgroundColor: color.panel },
  selected: { backgroundColor: color.winding, borderColor: color.winding },
  panel: { gap: space.xs, padding: space.lg, backgroundColor: color.panel, borderColor: color.line, borderWidth: 1 },
  eyebrow: { color: color.paper, fontFamily: font.display, fontSize: 21, letterSpacing: 0.6 },
  title: { color: color.paper, fontSize: font.title, fontWeight: '800' },
  name: { color: color.paper, fontSize: font.body, fontWeight: '700' },
  caption: { color: color.mutedText, fontSize: font.secondary },
  body: { color: color.paper, fontSize: font.body, lineHeight: 24 },
  accent: { color: color.winding, fontSize: font.secondary, fontWeight: '700' },
  fact: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    columnGap: space.lg, rowGap: space.xs, paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  factValue: { flexShrink: 1, color: color.paper, fontSize: font.body, fontWeight: '700' },
});
