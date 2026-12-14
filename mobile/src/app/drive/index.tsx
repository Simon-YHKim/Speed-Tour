import { useKeepAwake } from 'expo-keep-awake';
import { Redirect, router, useIsFocused, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { drive } from '@/features/drive/controller';
import { HudMap } from '@/features/drive/HudMap';
import { duration, useDrive, useDriveAction } from '@/features/drive/useDrive';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { s, WindingPage } from '@/winding/WindingPage';

function Awake() { useKeepAwake(); return null; }

export default function DriveHud() {
  const { venueId, direction, cmd } = useLocalSearchParams<{ venueId?: string; direction?: string; cmd?: string }>();
  const state = useDrive();
  const action = useDriveAction();
  const focus = useIsFocused();
  usePreventRemove(state.phase === 'live');
  const insets = useSafeAreaInsets();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const compact = wide && height < 500;
  useEffect(() => {
    let active = true;
    drive.enterFromRoute({ venueId, direction, cmd }).then(phase => {
      if (!active) return;
      const saved = drive.getSnapshot().row;
      if (phase === 'done' && saved) {
        router.replace({ pathname: '/drive/result/[sessionId]', params: { sessionId: saved.session_id } });
      }
      setError(phase === 'idle' ? '코스 준비 화면에서 일지 시작을 눌러 주세요.' : '');
    }).catch(() => { if (active) setError('일지를 열 수 없어요.'); });
    return () => { active = false; };
  }, [venueId, direction, cmd, attempt]);

  if (state.phase === 'recovery') return <Redirect href="/recovery" />;
  if (state.phase === 'rest') return <Redirect href="/drive/rest" />;
  const { metrics: m, course, row } = state;
  if (state.phase !== 'live' || !m || !row) return <WindingPage section="ROAD LIVE" footer={<>
    <ActionButton label="코스 목록" onPress={() => router.replace('/winding')} />
    {!!error && <ActionButton label="다시 열기" onPress={() => setAttempt(n => n + 1)} />}
  </>}><Text style={s.body}>{error || '일지를 여는 중…'}</Text></WindingPage>;

  const reverse = row.direction === 'BA';
  const available = !!m.position && m.speed !== null;
  const signal = m.signal === 'demo' ? '모의 위치 · 신호 대기' : !available ? 'GPS 신호 대기' :
    m.returned ? 'GPS 수신 복귀' : m.signal === 'offRoute' ? '경로 이탈' : m.signal === 'waiting' ? '경로 확인 중' : 'GPS 수신 중';
  const progress = available && m.matched ? m.progress : null;
  const remaining = progress !== null && course?.km != null ? course.km * (1 - progress) : null;
  const confirmed = duration(m.totals.movingMs + m.totals.stoppedMs);
  const stopLabel = m.suggestEnd ? '정차 후 마무리' : '정차 · 마무리';
  const moving = available && !m.stationary;
  function pause() {
    if (action.busy || moving) return;
    const confirm = () => void action.run(async () => {
      const current = drive.getSnapshot().metrics;
      if (current && current.speed !== null && !current.stationary) throw new Error('moving');
      await drive.pause();
    }, '안전하게 정차한 뒤 다시 눌러 주세요.');
    if (m?.activity === 'stopped' && m.stationary) confirm();
    else Alert.alert('안전한 곳에 정차했나요?', 'GPS로 정차를 확인할 수 없어요. 차를 세운 뒤에만 일지를 정리하세요.', [
      { text: '계속 기록', style: 'cancel' }, { text: '정차했어요', onPress: confirm },
    ]);
  }
  const lastFix = !available && m.lastFixUtcMs !== null
    ? '마지막 확인 ' + new Date(m.lastFixUtcMs).toLocaleTimeString('ko-KR', { hour12: false }) : null;
  const notice = state.notice || action.error || (m.suggestEnd ? '진출점 통과 · 계속 기록 중' : lastFix);
  const map = course && <HudMap course={course} position={available ? m.position : null}
    reverse={reverse} covered={m.covered} height="100%" />;
  return <View style={[hud.page, { paddingTop: insets.top, paddingBottom: Math.max(space.xs, insets.bottom),
    paddingLeft: insets.left + space.md, paddingRight: insets.right + space.md }]}>
    {focus && <Awake />}
    <View style={hud.header}>
      <View style={hud.flex}>
        <Text accessibilityRole="header" style={s.name} numberOfLines={1} maxFontSizeMultiplier={1.3}>{course?.name ?? '와인딩 일지'}</Text>
        <Text style={s.caption} maxFontSizeMultiplier={1.2}>{reverse ? 'B → A' : 'A → B'} · 일지 기록 중</Text>
      </View>
      <Text accessibilityLiveRegion="polite" style={hud.signal} maxFontSizeMultiplier={1.2}>{signal}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={stopLabel} accessibilityState={{ disabled: action.busy || moving }}
        style={hud.stop} disabled={action.busy || moving} onPress={pause}>
        <Text style={moving ? s.caption : s.name} maxFontSizeMultiplier={1.2}>{wide ? stopLabel : '정차'}</Text>
      </Pressable>
    </View>
    {!!notice && <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.2} style={hud.notice}>{notice}</Text>}
    <View style={[hud.stack, wide && hud.wide]}>
      <View style={[hud.panel, hud.speed, wide ? { flex: 0.43 } : { height: Math.min(208, height * 0.25) }]}>
        <Text style={s.caption} maxFontSizeMultiplier={1.2}>GPS 속도</Text>
        <View accessible accessibilityLabel={m.speed === null ? '속도 미확인' : `시속 ${m.speed}킬로미터`}
          style={[hud.readout, wide && { flexDirection: 'column', alignItems: 'flex-start' }]}>
          <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[hud.digits, { fontSize: compact ? 72 : 80 }]}>
            {m.speed ?? '—'}
          </Text>
          <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={s.caption}>km/h</Text>
        </View>
      </View>
      <View style={hud.stack}>
        <View style={hud.flex}>{map}</View>
        <View style={hud.stats}>
          <View style={[hud.panel, hud.stat, compact && hud.horizontal]}>
            <Text style={s.caption} maxFontSizeMultiplier={1.2}>확인된 시간</Text>
            <Text style={hud.value} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>{confirmed}</Text>
          </View>
          <View style={[hud.panel, hud.stat, compact && hud.horizontal]}>
            <Text style={s.caption} maxFontSizeMultiplier={1.2}>남은 거리</Text>
            <Text style={hud.value} numberOfLines={1} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit>
              {remaining === null ? '—' : remaining.toFixed(1)} <Text style={s.caption}>km</Text>
            </Text>
          </View>
        </View>
      </View>
    </View>
    <View style={hud.bottom}>
      <Text style={s.accent} maxFontSizeMultiplier={1.2}>진행 {progress === null ? '—' : Math.round(progress * 100) + '%'}</Text>
      {!!state.vehicleName && <Text style={[s.caption, { flexShrink: 1 }]} maxFontSizeMultiplier={1.2}
        numberOfLines={1}>{state.vehicleName}</Text>}
      <Text style={s.caption} maxFontSizeMultiplier={1.2}>{moving ? '정차 후 마무리' : '정차 후 조작'}</Text>
    </View>
  </View>;
}

const hud = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.base, gap: space.sm },
  header: { flexDirection: 'row', gap: space.sm, alignItems: 'center', minHeight: 56,
    borderBottomWidth: 1, borderColor: color.line, paddingVertical: space.xs },
  signal: { ...s.accent, maxWidth: '34%' },
  flex: { flex: 1 },
  stop: { borderWidth: 1, borderColor: color.line, minHeight: 48, minWidth: 56, paddingHorizontal: space.sm,
    justifyContent: 'center', alignItems: 'center' },
  notice: { ...s.body, borderLeftColor: color.shared, borderLeftWidth: 3, paddingLeft: space.md, backgroundColor: color.panel },
  stack: { flex: 1, gap: space.sm },
  wide: { flexDirection: 'row' },
  panel: { backgroundColor: color.panel, borderColor: color.line, borderWidth: 1, paddingHorizontal: space.md, paddingVertical: space.sm },
  speed: { justifyContent: 'center' },
  readout: { flexDirection: 'row', alignItems: 'baseline', columnGap: space.md },
  digits: { color: color.paper, fontFamily: font.display, includeFontPadding: false },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, minHeight: 72, justifyContent: 'center' },
  horizontal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, gap: space.xs },
  value: { flexShrink: 1, fontFamily: font.display, fontSize: 34, color: color.paper },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', gap: space.xs, paddingBottom: space.xs },
});
