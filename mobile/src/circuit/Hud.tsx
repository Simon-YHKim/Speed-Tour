import { useKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useReducer, useState } from 'react';
import { Text, View } from 'react-native';

import { foreground, onForegroundChange } from '@/adapters/location';
import { speedKmh } from '@/domain/drive';
import { duration, useDriveAction } from '@/features/drive/useDrive';
import { driveDateTime } from '@/features/journal/JournalSummary';
import { ActionButton } from '@/ui/ActionButton';
import { useHideBottomBar } from '@/ui/barRoutes';
import { Fact, s } from '@/winding/WindingPage';
import { CircuitPage } from './CircuitPage';
import type { TrackRun } from './run';
import type { CircuitSession } from './session';
import { lapTime, reasons, trackName } from './summary';
import { TrackDisplay, type Phase } from './TrackDisplay';

function Awake() { useKeepAwake(); return null; }

function phaseOf(run: TrackRun): Phase {
  if (!run.timed) return 'off';
  if (!run.fix) return run.awaitingNewLap ? 'gap' : 'initial';
  if (run.inPit) return 'pit';
  if (run.recorder.start !== null) return 'running';
  return run.awaitingNewLap ? 'restart' : 'waiting';
}

function Pit({ session, resume, done }: { session: CircuitSession; resume: () => void; done: () => void }) {
  const action = useDriveAction();
  const [confirmed, setConfirmed] = useState(false);
  const { track, recorder, timed, inPit } = session.run;
  const last = recorder.laps.at(-1);
  const save = () => action.run(async () => {
    await session.finish();
    done();
  }, '세션을 저장하지 못했어요');
  return <CircuitPage title={action.error ? '종료 · 저장 실패' : '피트 · 세션 관리'} section="PIT CONTROL"
    footer={session.closing ? <>
      <ActionButton label={action.busy ? '저장 중…' : '같은 기록 다시 저장'} disabled={action.busy} onPress={save} />
      {!!action.error && <ActionButton label="복구 가능한 기록 확인" variant="secondary"
        onPress={() => router.push({ pathname: '/circuit/records', params: { sessionId: session.id, review: '1' } })} />}
    </> : !confirmed ? <ActionButton label="안전한 곳에 정차했어요" onPress={() => setConfirmed(true)} /> : <>
      <ActionButton label="새 구간으로 계속" disabled={action.busy} onPress={resume} />
      <ActionButton label="세션 종료 · 저장" variant="secondary" disabled={action.busy} onPress={save} />
    </>}>
    <Text style={s.title} accessibilityRole={action.error ? 'alert' : 'header'}>
      {action.error || (session.closing ? '세션을 저장하고 있어요' : '정차 후 세션을 관리하세요')}
    </Text>
    <Text style={s.body}>{trackName(track.venueId, track.id)}</Text>
    {session.endedAt !== null && <Fact label="최초 종료 시각" value={driveDateTime(session.endedAt)} />}
    {!!action.error && <View style={s.panel}>
      <Text style={s.body}>같은 세션과 최초 종료 시각으로 다시 저장해요.</Text>
      <Fact label="마지막 저장" value={driveDateTime(session.lastSavedAt)} />
      <Text style={s.caption}>앱을 닫으면 서킷 기록에서 마지막 저장 시점까지 복구할 수 있어요.</Text>
    </View>}
    <Fact label="세션 경과" value={duration(session.elapsed)} />
    {timed ? <>
      <Fact label="참고 랩" value={String(recorder.laps.filter(lap => lap.reason === 'REFERENCE').length)} />
      {!session.closing && <Fact label="계측 중단" value={inPit ? '피트 진입' : '화면 이탈'} />}
      {last && <Fact label={'LAP ' + last.lapIndex} value={reasons[last.reason]} />}
    </> : <Text style={s.body}>랩 계측 안 함 · 세션 경과만 기록합니다.</Text>}
    {!session.closing && <Text style={s.caption}>위치 수신을 멈췄어요. 재개하면 새 구간부터 기록합니다.</Text>}
    {!session.closing && session.failed && <Text accessibilityRole="alert" style={s.body}>저장 실패 · 자동 재시도 중</Text>}
  </CircuitPage>;
}

export function CircuitHud({ session, done }: { session: CircuitSession; done: () => void }) {
  useHideBottomBar();
  const [, redraw] = useReducer(n => n + 1, 0);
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
  if (session.paused) return <Pit session={session} done={done} resume={() => {
    session.resume();
    redraw();
  }} />;

  const { fix, track, recorder } = run;
  const speed = fix ? speedKmh(fix.speed) : null;
  const previous = recorder.laps.findLast(lap => lap.reason === 'REFERENCE');
  const elapsed = session.elapsed;
  const phase = phaseOf(run);
  const lap = phase === 'running' && recorder.start !== null ? lapTime(elapsed - recorder.start) : undefined;
  return <>
    <Awake />
    <TrackDisplay track={track} phase={phase} elapsed={duration(elapsed)} speed={speed} position={fix}
      lap={lap} ordinal={lap ? recorder.laps.length + 1 : undefined}
      previous={previous ? lapTime(previous.end - previous.start) : undefined}
      failed={session.failed} moving={speed !== null && speed > 3}
      onAction={() => {
        const current = run.fix && speedKmh(run.fix.speed);
        if (current !== null && current > 3) return;
        session.pause(true);
        redraw();
      }} />
  </>;
}
