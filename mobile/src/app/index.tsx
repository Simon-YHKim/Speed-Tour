import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import winding from '@/data/generated/winding.json';
import { art } from '@/kit';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

/**
 * G01 시작·복원. Until session storage lands (S3/S5) there is nothing to restore, so this screen
 * only states the catalog and session status and moves on to mode select.
 */
export default function Start() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width > height || width >= 720;

  return (
    <Screen>
      <SectionTitle>ROADBOOK</SectionTitle>
      <View style={[styles.body, wide && styles.bodyWide]}>
        <View style={[styles.hero, wide && styles.column]}>
          <Image source={art.garage} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
          <View style={styles.heroShade} />
          <View style={styles.heroText}>
            <Text style={styles.heroTag}>RALLY ROADBOOK</Text>
            <Text style={styles.heroTitle}>랠리 로드북</Text>
          </View>
        </View>
        <View style={wide && styles.column}>
          <Eyebrow>드라이브 카드</Eyebrow>
          <Title>오늘은 어떤 길로 갈까요?</Title>
          <Row label="카탈로그" value={`와인딩 ${winding.venues.length}곳 · 기기에 저장됨`} />
          <Row label="세션 상태" value="대기" />
        </View>
      </View>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        <ActionButton label="시작하기" onPress={() => router.replace('/explore')} />
      </View>
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}, ${value}`}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  bodyWide: { flexDirection: 'row', gap: space.lg },
  column: { flex: 1 },
  hero: {
    height: 200,
    marginTop: space.lg,
    marginHorizontal: space.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    borderBottomWidth: 3,
    borderBottomColor: color.disabled,
  },
  heroShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '50%',
    backgroundColor: color.ink,
    opacity: 0.5,
  },
  heroText: { position: 'absolute', left: space.lg, bottom: space.lg },
  heroTag: { fontFamily: font.display, fontSize: 11, letterSpacing: 2, color: color.paper },
  heroTitle: { marginTop: space.xs, fontSize: 32, fontWeight: '800', color: color.paper },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  rowLabel: { fontSize: font.secondary, color: color.mutedText },
  rowValue: { flexShrink: 1, fontSize: font.body, fontWeight: '700', color: color.paper, textAlign: 'right' },
  footer: {
    flexDirection: 'row',
    paddingTop: space.lg,
    paddingHorizontal: space.lg,
    backgroundColor: color.topRail,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
});
