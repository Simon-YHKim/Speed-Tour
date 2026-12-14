import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';

import { getWindingCourse } from '@/data/winding';
import { drive } from '@/features/drive/controller';
import { TrialSummary } from '@/features/drive/TrialSummary';
import { saveFailed, useDrive, useDriveAction } from '@/features/drive/useDrive';
import { ResultCard } from '@/features/journal/DriveTicket';
import { JournalNote } from '@/features/journal/JournalNote';
import { JournalLoadError, JournalPage } from '@/features/journal/JournalPage';
import { driveDateTime, JournalFact, JournalSummary } from '@/features/journal/JournalSummary';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { readSessionVehicle, type SessionVehicle } from '@/profile/store';
import { getJournal, readSessionNote, type Journal } from '@/storage/journal';
import { getActiveSession, lastSavedUtc } from '@/storage/sessions';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';

async function loadResult(id: string) {
  const [journal, vehicle] = await Promise.all([getJournal(id), readSessionVehicle(id).catch(() => null)]);
  if (journal) return { journal, vehicle, note: await readSessionNote(id), pending: null };
  const active = await getActiveSession();
  return { journal: null, vehicle, note: null, pending: active?.session_id === id && active.mode === 'road' ? active : null };
}

export default function DriveResult() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const load = useCallback(() => loadResult(sessionId), [sessionId]);
  const { snapshot, reload } = useJournalQuery(load);
  const data = snapshot.status === 'ready' ? snapshot.data : null;
  const pending = data?.pending;
  const current = useDrive();
  const action = useDriveAction();
  const live = current.row?.session_id === sessionId && current.phase === 'live';
  const endedAt = current.row?.session_id === sessionId ? current.pendingEndedAt : null;
  const failed = !!action.error || (endedAt != null && !action.busy);
  const records = () => router.navigate('/records');
  const retry = () => void action.run(async () => {
    const phase = await drive.enter();
    if (drive.getSnapshot().row?.session_id === sessionId && (phase === 'rest' || phase === 'recovery')) {
      await drive.finish();
    }
    reload();
  }, saveFailed);
  return <JournalPage title="주행 결과" onBack={records} footer={pending ? <>
    {!live && <ActionButton label="다시 저장" disabled={action.busy} onPress={retry} />}
    <ActionButton label="진행 중 기록 복구" variant="secondary" disabled={action.busy}
      onPress={() => router.replace('/recovery')} />
  </> : <>
    {data?.journal && <ActionButton label="일지 보기"
      onPress={() => router.push({ pathname: '/journal/[sessionId]', params: { sessionId } })} />}
    <ActionButton label="기록함" variant="secondary" onPress={records} />
  </>}>
    {snapshot.status === 'loading' && <Text style={s.body}>결과를 여는 중…</Text>}
    {snapshot.status === 'error' && <JournalLoadError reload={reload} />}
    {data && !data.journal && !pending && <Text style={s.body}>저장된 주행 결과가 없어요.</Text>}
    {pending && <>
      <Text style={s.accent}>{live ? '기록 중' : failed ? '저장 실패' : '미완료 기록'}</Text>
      <Text accessibilityRole="alert" style={s.title}>
        {live ? '진행 중인 주행이에요.' : failed ? '일지를 저장하지 못했어요' : '아직 저장되지 않았어요'}
      </Text>
      <ResultCard row={pending} name={getWindingCourse(pending.venue_id ?? '')?.name ?? '드라이브 일지'}
        vehicle={data.vehicle} />
      <View style={s.panel}>
        {!live && <Text style={s.name}>다시 저장해도 기록은 하나로 남아요.</Text>}
        {endedAt != null && <JournalFact label="종료 시각" value={driveDateTime(endedAt)} />}
        <JournalFact label="마지막 저장" value={driveDateTime(lastSavedUtc(pending))} />
      </View>
    </>}
    {data?.journal && <SavedResult journal={data.journal} vehicle={data.vehicle} note={data.note} />}
    {!pending && <View style={s.row}>
      <ActionButton label="다른 와인딩" variant="secondary" onPress={() => router.replace('/winding')} />
      <ActionButton label="홈" variant="secondary" onPress={() => router.navigate('/explore')} />
    </View>}
  </JournalPage>;
}

function SavedResult({ journal, note, vehicle }: { journal: Journal; note: string | null; vehicle: SessionVehicle | null }) {
  const current = useDrive();
  const report = current.phase === 'done' && current.row?.session_id === journal.session_id ? current.report : null;
  const outcome = journal.outcome === 'arrival' ? '진출점까지 기록' : journal.outcome === 'early' ? '중간 종료' : '종료 지점 미확인';
  return <>
    <Text style={s.accent}>{outcome}</Text>
    <Text accessibilityRole="header" style={s.title}>
      {journal.outcome === 'early' ? '여기까지의 일지를 저장했어요' : '일지를 저장했어요'}
    </Text>
    <ResultCard row={journal} name={journal.courseName} vehicle={vehicle} />
    <JournalNote key={journal.session_id} id={journal.session_id} note={note} />
    <JournalSummary row={journal} />
    {report && <TrialSummary report={report} />}
  </>;
}
