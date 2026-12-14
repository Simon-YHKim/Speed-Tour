import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';

import { getWindingCourse } from '@/data/winding';
import { drive } from '@/features/drive/controller';
import { TrialSummary } from '@/features/drive/TrialSummary';
import { saveFailed, useDrive, useDriveAction } from '@/features/drive/useDrive';
import { JournalNote } from '@/features/journal/JournalNote';
import { JournalLoadError, JournalPage } from '@/features/journal/JournalPage';
import { driveDateTime, JournalFact, JournalSummary, sessionDirection } from '@/features/journal/JournalSummary';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { getJournal, readSessionNote, type Journal } from '@/storage/journal';
import { getActiveSession, lastSavedUtc, type RoadSession } from '@/storage/sessions';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';

async function loadResult(id: string) {
  const journal = await getJournal(id);
  if (journal) return { journal, note: await readSessionNote(id), pending: null };
  const active = await getActiveSession();
  return { journal: null, note: null, pending: active?.session_id === id && active.mode === 'road' ? active : null };
}

export default function DriveResult() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const load = useCallback(() => loadResult(sessionId), [sessionId]);
  const { snapshot, reload } = useJournalQuery(load);
  const data = snapshot.status === 'ready' ? snapshot.data : null;
  const journal = data?.journal;
  return <JournalPage section="DRIVE RESULT" footer={<>
    {journal && <ActionButton label="일지 상세" variant="winding"
      onPress={() => router.push({ pathname: '/journal/[sessionId]', params: { sessionId } })} />}
    <ActionButton label="기록함" variant="secondary" onPress={() => router.navigate('/records')} />
  </>}>
    {snapshot.status === 'loading' && <Text style={s.body}>결과를 여는 중…</Text>}
    {snapshot.status === 'error' && <JournalLoadError reload={reload} />}
    {data && !data.journal && !data.pending && <Text style={s.body}>저장된 주행 결과가 없어요.</Text>}
    {data?.pending && <PendingResult row={data.pending} reload={reload} />}
    {journal && <SavedResult journal={journal} note={data?.note ?? null} />}
    <View style={s.row}>
      <ActionButton label="다른 와인딩" variant="secondary" onPress={() => router.replace('/winding')} />
      <ActionButton label="홈" variant="secondary" onPress={() => router.navigate('/explore')} />
    </View>
  </JournalPage>;
}

function SavedResult({ journal, note }: { journal: Journal; note: string | null }) {
  const current = useDrive();
  const report = current.phase === 'done' && current.row?.session_id === journal.session_id ? current.report : null;
  const direction = sessionDirection(journal.direction);
  const outcome = journal.outcome === 'arrival' ? '도착' : journal.outcome === 'early' ? '중간 종료' : '종료 지점 미확인';
  return <>
    <Text style={s.caption} accessibilityLabel={`${journal.courseName}, ${direction.spoken}`}>
      {journal.courseName} · {direction.visual}
    </Text>
    <Text accessibilityRole="header" style={s.title}>{journal.outcome === 'arrival' ? '드라이브 완료' : '드라이브 결과'}</Text>
    <Text style={s.accent}>{outcome}</Text>
    <JournalSummary row={journal} large />
    {report && <TrialSummary report={report} />}
    <JournalNote key={journal.session_id} id={journal.session_id} note={note} />
  </>;
}

function PendingResult({ row, reload }: { row: RoadSession; reload: () => void }) {
  const current = useDrive();
  const action = useDriveAction();
  const live = current.row?.session_id === row.session_id && current.phase === 'live';
  const course = row.venue_id ? getWindingCourse(row.venue_id) : undefined;
  return <>
    <Text accessibilityRole="header" style={s.title}>{course?.name ?? '드라이브 일지'}</Text>
    <Text accessibilityRole="alert" style={s.body}>{live ? '진행 중인 주행이에요.' : action.error || '아직 결과가 저장되지 않았어요.'}</Text>
    <JournalFact label="마지막 저장" value={driveDateTime(lastSavedUtc(row))} />
    {live ? <ActionButton label="주행 복구" variant="winding" onPress={() => router.replace('/recovery')} />
      : <ActionButton label="다시 저장" variant="winding" disabled={action.busy}
          onPress={() => void action.run(async () => {
            const phase = await drive.enter();
            if (drive.getSnapshot().row?.session_id !== row.session_id || (phase !== 'rest' && phase !== 'recovery')) {
              reload();
              return;
            }
            await drive.finish();
            reload();
          }, saveFailed)} />}
  </>;
}
