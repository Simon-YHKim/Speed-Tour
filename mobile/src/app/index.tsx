import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import winding from '@/data/generated/winding.json';
import { art } from '@/kit';
import { completeStart, hasCompletedStart } from '@/storage/firstRun';
import { getActiveSession } from '@/storage/sessions';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

type StartState = 'loading' | 'first' | 'returning' | 'saving' | 'complete' | 'read-error' | 'save-error';

export default function Start() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width > height || width >= 720;
  const [state, setState] = useState<StartState>('loading');
  const [recoverable, setRecoverable] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([hasCompletedStart(), getActiveSession().catch(() => null)]).then(
      ([complete, session]) => {
        if (!active) return;
        const road = session?.mode === 'road';
        setRecoverable(road);
        setState(complete ? (road ? 'returning' : 'complete') : 'first');
      },
      () => { if (active) setState('read-error'); },
    );
    return () => { active = false; };
  }, []);

  if (state === 'loading') {
    return <ActivityIndicator style={styles.loading} color={color.shared} accessibilityLabel="시작 상태 확인 중" />;
  }
  if (state === 'complete') return <Redirect href="/explore" />;

  const warning = state === 'read-error' ? '최초 실행 여부를 읽을 수 없어요.'
    : state === 'save-error' ? '시작 상태를 저장하지 못했어요. 다음 실행 때 이 화면이 다시 열릴 수 있어요.'
    : '';

  async function start() {
    setState('saving');
    try {
      await completeStart();
      // Kit G01 → G02: offer location and nearby alerts before the home screen (they default to off).
      router.replace('/permissions');
    } catch {
      setState('save-error');
    }
  }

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
          <Row label="세션 상태" value={recoverable ? '기록 보존됨' : '대기'} />
          {recoverable && <ActionButton label="주행 기록 복구" onPress={() => router.push('/recovery')} />}
        </View>
      </View>
      {warning && <Text accessibilityRole="alert" style={styles.warning}>{warning}</Text>}
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        {warning ? (
          <ActionButton label="저장 없이 둘러보기" onPress={() => setState('complete')} />
        ) : state === 'returning' ? (
          <ActionButton label="둘러보기" onPress={() => setState('complete')} />
        ) : (
          <ActionButton label={state === 'saving' ? '저장 중…' : '시작하기'} disabled={state === 'saving'} onPress={start} />
        )}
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
  loading: { flex: 1 },
  warning: { color: color.shared, fontSize: font.secondary, padding: space.md },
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
