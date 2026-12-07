import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { drive } from '@/features/drive/controller';
import { duration, followResume, saveFailed, useDrive, useDriveAction } from '@/features/drive/useDrive';
import { JournalFact, UnknownTimeNote } from '@/features/journal/JournalSummary';
import { formatDuration } from '@/format/duration';
import { font, color } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { s, WindingPage } from '@/winding/WindingPage';

// Match duration(), which displays whole seconds rounded down.
const spokenDuration = (ms: number) => formatDuration(Math.floor(ms / 1000) * 1000);

export default function DriveRest() {
  const state = useDrive();
  const action = useDriveAction();
  const [loadError, setLoadError] = useState('');
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let active = true;
    drive.enter().then(async phase => {
      if (!active) return;
      setChecked(true);
      if (phase === 'live') router.replace('/drive');
      if (phase === 'idle') setLoadError('열린 일지가 없어요.');
    }).catch(() => { if (active) { setChecked(true); setLoadError('일지를 확인할 수 없어요.'); } });
    return () => { active = false; };
  }, []);
  if (state.phase === 'recovery') return <Redirect href="/recovery" />;
  const enabled = state.phase === 'rest' && !action.busy;
  // With no open journal (closed elsewhere, or a stale pause), offer a way out instead of dead buttons.
  const closed = checked && !action.busy && (state.phase === 'idle' || state.phase === 'done');
  const m = state.metrics;
  const elapsed = state.pausedAt ?? m?.totals.elapsedMs ?? 0;
  return <WindingPage section="DRIVE PAUSED" footer={<>
    <ActionButton label="같은 일지 재개" variant="winding" disabled={!enabled}
      onPress={() => void action.run(async () => { followResume(await drive.resume()); }, '재개하지 못했어요.')} />
    <ActionButton label={action.error === saveFailed && !closed ? '다시 저장' : '종료하고 저장'} variant="secondary" disabled={!enabled}
      onPress={() => void action.run(async () => {
        const sessionId = await drive.finish();
        router.replace({ pathname: '/drive/result/[sessionId]', params: { sessionId } });
      }, saveFailed)} />
  </>}>
    <Text style={s.caption}>{state.course?.name}</Text>
    <Text style={s.title}>일시정지</Text>
    {!!m && <><View style={s.panel} accessible accessibilityRole="text"
      accessibilityLabel={`정지 시점 경과시간, ${spokenDuration(elapsed)}`}>
      <Text style={s.caption}>정지 시점 경과시간</Text>
      <Text style={{ color: color.paper, fontFamily: font.display, fontSize: 46 }}>
        {duration(elapsed)}
      </Text>
    </View>
      <JournalFact label="이동" value={duration(m.totals.movingMs)} spoken={spokenDuration(m.totals.movingMs)} />
      <JournalFact label="정차·휴식" value={duration(m.totals.stoppedMs)} spoken={spokenDuration(m.totals.stoppedMs)} />
      <JournalFact label="미확인" value={duration(m.totals.unknownMs)} spoken={spokenDuration(m.totals.unknownMs)} />
      <UnknownTimeNote />
    </>}
    {closed ? <ActionButton label="탐색으로" variant="secondary" onPress={() => router.replace('/explore')} />
      : <ActionButton label="위치·권한 확인" variant="secondary" disabled={action.busy} onPress={() => router.replace('/recovery')} />}
    {!!(closed || action.error || loadError || state.notice) && <Text style={s.caption} accessibilityRole="alert">
      {closed ? state.notice || loadError || '열린 일지가 없어요.' : action.error || loadError || state.notice}
    </Text>}
  </WindingPage>;
}
