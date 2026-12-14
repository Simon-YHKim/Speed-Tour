import { useKeepAwake } from 'expo-keep-awake';
import { Redirect, router, useIsFocused, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { drive } from '@/features/drive/controller';
import { HudMap } from '@/features/drive/HudMap';
import { duration, useDrive, useDriveAction } from '@/features/drive/useDrive';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen, SectionTitle } from '@/ui/Screen';
import { Fact, s, WindingPage } from '@/winding/WindingPage';

function Awake() { useKeepAwake(); return null; }

export default function DriveHud() {
  const { venueId, direction, cmd } = useLocalSearchParams<{ venueId?: string; direction?: string; cmd?: string }>();
  const state = useDrive();
  const action = useDriveAction();
  const focus = useIsFocused();
  usePreventRemove(state.phase === 'live');
  const insets = useSafeAreaInsets();
  const [continueId, setContinueId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const compact = wide && height < 500;
  useEffect(() => {
    let active = true;
    drive.enter({ venueId, direction, cmd }).then(phase => {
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
  const signal = m.signal === 'demo' ? '모의 위치 · 신호 대기' : m.signal === 'offRoute' ? '경로 이탈' :
    m.speed === null ? '신호 대기' : m.signal === 'waiting' ? '위치 확인 중' : 'GPS 수신';
  const remaining = m.matched && m.progress !== null && course?.km != null ? course.km * (1 - m.progress) : null;
  const speedPanel = <View style={[s.panel, compact && { paddingVertical: space.xs }]}>
    <Text style={s.caption}>GPS 속도 · 참고 기록</Text>
    <Text accessibilityLiveRegion="polite" style={[s.body, { color: color.shared }]}>{signal}</Text>
    <View accessible accessibilityLabel={m.speed === null ? '속도 미확인' : `시속 ${m.speed}킬로미터`}
      style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1}
        style={{ fontFamily: font.display, color: color.paper, fontSize: compact ? 56 : 78 }}>
        {m.speed ?? '—'}
      </Text>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={s.accent}>km/h</Text>
    </View>
  </View>;
  return <Screen winding>
    {focus && <Awake />}
    <ScrollView contentContainerStyle={s.scroll}>
      <SectionTitle winding compact={compact}>ROAD LIVE</SectionTitle>
      <View style={[s.content, { flexDirection: wide ? 'row' : 'column', gap: space.md }, compact && { marginTop: space.xs }]}>
        <View style={[{ gap: space.sm }, wide && { flex: 1.2 }]}>
          <Text style={s.accent}>{reverse ? 'B → A' : 'A → B'}　/　주행 중</Text>
          <Text style={s.title}>{course?.name ?? '와인딩 일지'}</Text>
          {!wide && speedPanel}
          {course && <HudMap course={course} position={m.position} reverse={reverse} compact={compact} />}
          {m.suggestEnd && continueId !== row.session_id && <View style={s.panel}>
            <Text accessibilityRole="alert" style={s.accent}>{"진출점에 도착했어요. 정차한 뒤 '정차·일시정지'를 누르면 저장할 수 있어요."}</Text>
            <ActionButton label="계속 기록" variant="secondary" onPress={() => setContinueId(row.session_id)} />
          </View>}
        </View>
        <View style={[{ gap: compact ? 0 : space.sm }, wide && { flex: 1 }]}>
          {wide && speedPanel}
          {remaining !== null && <Fact label="진출점까지" value={`${remaining.toFixed(1)} km`} />}
          <Fact label={m.complete ? '경과시간' : '확인된 구간 합계'} value={duration(m.totals.elapsedMs)} />
          {m.progress !== null && <><Text style={s.caption}>코스 진행률　{Math.round(m.progress * 100)}%</Text>
            <View style={{ height: space.xs, backgroundColor: color.line }}>
              <View style={{ flex: 1, width: `${m.progress * 100}%`, backgroundColor: color.winding }} />
            </View></>}
        </View>
      </View>
      {!!(state.notice || action.error) && <Text accessibilityRole="alert" style={s.caption}>{state.notice || action.error}</Text>}
    </ScrollView>
    <View style={[s.footer, { justifyContent: 'flex-end', paddingBottom: Math.max(space.sm, insets.bottom) }]}>
      <View style={wide ? { width: 220 } : { flex: 1 }}>
        <ActionButton label="정차·일시정지" variant="winding" disabled={action.busy}
          onPress={() => void action.run(async () => { await drive.pause(); }, '휴식 상태 저장 실패')} />
      </View>
    </View>
  </Screen>;
}
