import { useKeepAwake } from 'expo-keep-awake';
import { useFocusEffect } from 'expo-router';
import { useCallback, useReducer, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { foreground, onForegroundChange } from '@/adapters/location';
import { speedKmh } from '@/domain/drive';
import { HudMap } from '@/features/drive/HudMap';
import { duration, useDriveAction } from '@/features/drive/useDrive';
import { JournalPage } from '@/features/journal/JournalPage';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Fact, s } from '@/winding/WindingPage';
import type { CircuitSession } from './session';
import { lapTime, trackName } from './summary';

function Awake() { useKeepAwake(); return null; }

export function CircuitHud({ session, done }: { session: CircuitSession; done: () => void }) {
  const [, redraw] = useReducer(n => n + 1, 0);
  const [controls, setControls] = useState(false);
  const action = useDriveAction();
  const { height, width } = useWindowDimensions();
  const wide = width > height;
  const { run } = session;
  useFocusEffect(useCallback(() => {
    if (!foreground()) session.pause(false);
    else session.connect();
    const listener = onForegroundChange(active => {
      if (!active) session.pause(false);
      redraw();
    });
    const timer = setInterval(() => { session.update(); redraw(); }, 250);
    return () => {
      clearInterval(timer);
      listener.remove();
      session.pause(false);
    };
  }, [session]));
  const { fix, track, recorder } = run;
  const speed = fix ? speedKmh(fix.speed) : null;
  const label = trackName(track.venueId, track.id);
  const timed = run.timed;
  const last = recorder.laps.at(-1);
  const elapsed = session.elapsed;
  const status = !fix ? '신호 대기' : run.inPit ? '피트 레인' :
    !timed ? '계측 없음' : recorder.start === null ? '계측선 대기' : 'LAP ' + (recorder.laps.length + 1);

  if (session.paused || controls) return <JournalPage circuit section="PIT CONTROL" footer={<>
    <ActionButton label="계속 주행" variant="circuit" disabled={action.busy || session.closing} onPress={() => {
      if (session.paused) session.resume();
      setControls(false);
      redraw();
    }} />
    <ActionButton label={action.error ? '다시 저장' : '정차 확인 · 종료'} variant="secondary" disabled={action.busy || (speed ?? 0) > 3}
      onPress={() => action.run(async () => { await session.finish(); done(); }, '저장하지 못했어요. 다시 시도하세요.')} />
  </>}>
    <Text style={s.title}>{session.closing ? '종료 시각을 보존했어요' : session.paused ? '기록 대기 중' : '정차 후 조작하세요'}</Text>
    <Text style={s.body}>{label}</Text>
    <Fact label="세션 경과" value={duration(elapsed)} />
    {timed && <Fact label="참고 랩" value={String(recorder.laps.filter(lap => lap.reason === 'REFERENCE').length)} />}
    <Text style={s.caption}>{session.closing ? '저장이 완료되기 전에는 이 화면에서 다시 저장할 수 있어요.' : session.paused ? '위치 수신을 멈췄어요. 재개하면 새 구간부터 기록합니다.' :
      timed ? '지금 종료하면 진행 중인 랩은 미완료로 남아요.' : '이 세션은 총 경과 시간만 저장합니다.'}</Text>
    {!session.paused && timed && <ActionButton label="피트 진입" variant="secondary" disabled={(speed ?? 0) > 3}
      onPress={() => { session.pause(true); redraw(); }} />}
    {!!action.error && <Text accessibilityRole="alert" style={s.body}>{action.error}</Text>}
  </JournalPage>;

  return <JournalPage circuit section="TRACK HUD" footer={
    <ActionButton label="정차 후 세션 관리" variant="secondary" onPress={() => setControls(true)} />
  }>
    <Awake />
    <Text style={s.name}>{label}</Text>
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.md }}>
      <View style={{ flexGrow: 1 }}>
        <Text style={{ color: color.circuit, fontSize: 24, fontWeight: '800' }}>{status}</Text>
        <Text style={{ color: color.paper, fontFamily: font.display, fontSize: wide ? 44 : 66 }}>
          {speed === null ? '—' : speed}<Text style={{ fontSize: 20 }}> km/h</Text>
        </Text>
        {timed && <Fact label="현재 랩" value={recorder.start === null ? '—' : lapTime(elapsed - recorder.start)} />}
        <Fact label="세션" value={duration(elapsed)} />
      </View>
      <View style={{ width: wide ? '50%' : '100%' }}>
        <HudMap course={{ name: label, route: [...run.route.points], entry: null, exit: null }}
          circuit={track.direction} position={fix} reverse={false} compact={wide} />
      </View>
    </View>
    {timed && <Text style={s.caption}>GPS 참고용 · {last?.reason === 'REFERENCE' ? '직전 랩 ' + lapTime(last.end - last.start) : '개인 최고 비교 제외'}</Text>}
    {session.failed && <Text accessibilityRole="alert" style={s.body}>저장 실패 · 자동 재시도 중</Text>}
  </JournalPage>;
}
