import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { configureNearby } from '@/adapters/geofence';
import { readPermissions, requestNearbyPermissions } from '@/adapters/proximityPermissions';
import app from '../../app.json';
import { catalog, catalogTotals } from '@/archive/catalog';
import { art } from '@/kit';
import { completeStart, hasCompletedStart } from '@/storage/firstRun';
import { getActiveSession } from '@/storage/sessions';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

type StartState = 'loading' | 'first' | 'returning' | 'saving' | 'complete' | 'read-error' | 'save-error';

export default function Start() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width > height || width >= 720;
  const [state, setState] = useState<StartState>('loading');
  const [recoverable, setRecoverable] = useState<string | null>(null);
  const [nearby, setNearby] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    let active = true;
    Promise.all([hasCompletedStart(), getActiveSession().catch(() => null)]).then(
      ([complete, session]) => {
        if (!active) return;
        setRecoverable(session?.mode ?? null);
        setState(complete ? (session ? 'returning' : 'complete') : 'first');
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
    if (started.current) return;
    started.current = true;
    setState('saving');
    try {
      if (Platform.OS !== 'web') {
        const foreground = await Location.getForegroundPermissionsAsync();
        if (!foreground.granted && foreground.canAskAgain) await Location.requestForegroundPermissionsAsync();
        if (nearby) {
          await requestNearbyPermissions();
          if ((await readPermissions()).ready) await configureNearby(true, 1000);
        }
      }
    } catch {
      // Manual region selection remains available if a system permission API is unavailable.
    }
    try {
      await completeStart();
      router.replace('/explore');
    } catch {
      setState('save-error');
    }
  }

  return (
    <Screen>
      <SectionTitle>WELCOME</SectionTitle>
      <ScrollView style={styles.body} contentContainerStyle={[styles.content, wide && styles.bodyWide]}>
        <View style={[styles.hero, wide && styles.column]}>
          <Image source={art.garage} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
          <View style={styles.heroShade} />
          <View style={styles.heroText}>
            <Text style={styles.heroTag}>WINDING  /  CIRCUIT</Text>
            <Text style={styles.heroTitle}>{app.expo.name}</Text>
          </View>
        </View>
        <View style={wide && styles.column}>
          <Eyebrow>드라이브 카드</Eyebrow>
          <Title>오늘은 어떤 길로 갈까요?</Title>
          <Row label="지도 탐색" value={`와인딩 ${catalogTotals.winding}곳 · 서킷 ${catalogTotals.circuit}곳`} />
          <Row label="전체 아카이브" value={`${catalog.length}개 항목`} />
          <Row label="세션 상태" value={recoverable ? '기록 보존됨' : '대기'} />
          {recoverable && <ActionButton label="주행 기록 복구" onPress={() => router.push(recoverable === 'circuit' ? '/circuit/records' : '/recovery')} />}
          {(state === 'first' || state === 'saving') && Platform.OS !== 'web' && <View style={styles.permissions}>
            <Text style={styles.permissionNote}>앱 사용 중 위치로 주변 코스를 찾습니다. 위치 권한 없이도 지역을 선택할 수 있어요.</Text>
            <Pressable accessibilityRole="checkbox" accessibilityLabel="근접 알림 켜기"
              accessibilityState={{ checked: nearby, disabled: state === 'saving' }}
              disabled={state === 'saving'} onPress={() => setNearby(!nearby)} style={styles.preference}>
              <Text style={styles.preferenceLabel}>근접 알림 켜기</Text>
              <Text style={styles.preferenceValue}>{nearby ? '켜짐' : '꺼짐'}</Text>
            </Pressable>
            {nearby && <Text style={styles.permissionNote}>코스 입구 근처를 지나면 알려드려요. 알림과 백그라운드 위치를 허용해 주세요.
              {Platform.OS === 'android' && Number(Platform.Version) >= 30 ? ' 기기 설정이 열리면 위치를 ‘항상 허용’으로 선택할 수 있어요.' : ''}
            </Text>}
          </View>}
        </View>
      </ScrollView>
      {warning && <Text accessibilityRole="alert" style={styles.warning}>{warning}</Text>}
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        {warning ? (
          <ActionButton label="저장 없이 둘러보기" onPress={() => setState('complete')} />
        ) : state === 'returning' ? (
          <ActionButton label="둘러보기" onPress={() => setState('complete')} />
        ) : (
          <ActionButton label={state === 'saving' ? '권한 확인 중…' : '시작하기'} disabled={state === 'saving'} onPress={start} />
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
  content: { flexGrow: 1, paddingBottom: space.md },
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
  permissions: { marginHorizontal: space.lg, marginTop: space.md, gap: space.xs },
  permissionNote: { color: color.mutedText, fontSize: font.secondary },
  preference: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: minTarget,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  preferenceLabel: { color: color.paper, fontSize: font.body, fontWeight: '700' },
  preferenceValue: { color: color.shared, fontSize: font.secondary },
  footer: {
    flexDirection: 'row',
    paddingTop: space.lg,
    paddingHorizontal: space.lg,
    backgroundColor: color.topRail,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
});
