import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text } from 'react-native';

import { AdSlot } from '@/ads/AdSlot';
import { ConfirmDeletion } from '@/features/journal/ConfirmDeletion';
import { DriveReview } from '@/features/journal/DriveReview';
import { JournalNote } from '@/features/journal/JournalNote';
import { JournalLoadError, JournalPage } from '@/features/journal/JournalPage';
import { driveDateTime, JournalFact, JournalSummary, sessionDirection } from '@/features/journal/JournalSummary';
import { JournalTrace } from '@/features/journal/JournalTrace';
import { JournalVehicle } from '@/features/journal/JournalVehicle';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import type { Coordinate } from '@/geo/nearby';
import { clearSessionVehicle, emptyProfile, readProfile, readSessionVehicle } from '@/profile/store';
import { deleteJournal, getJournal, readSessionNote } from '@/storage/journal';
import { ActionButton } from '@/ui/ActionButton';
import { findCourse } from '@/winding/catalog';
import { s } from '@/winding/WindingPage';

const emptyRoute: readonly Coordinate[] = [];

export default function JournalDetail() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const load = useCallback(async () => {
    const journal = await getJournal(sessionId);
    if (!journal) return journal;
    const [note, vehicle, profile] = await Promise.all([readSessionNote(sessionId),
      readSessionVehicle(sessionId).catch(() => null), readProfile().catch(() => emptyProfile())]);
    return { journal, note, vehicle, garage: profile.vehicles };
  }, [sessionId]);
  const { snapshot, reload } = useJournalQuery(load);
  const data = snapshot.status === 'ready' ? snapshot.data : null;
  const course = findCourse(data?.journal.venue_id);
  const direction = sessionDirection(data?.journal.direction ?? null);

  return <JournalPage section="DRIVE JOURNAL" footer={<>
    <ActionButton label="기록함" variant="winding" onPress={() => router.navigate('/records')} />
    {data && <ActionButton label="같은 길 브리핑" variant="secondary" disabled={!course}
      onPress={() => {
        if (course) router.push({ pathname: '/winding/[id]/briefing',
          params: { id: course.id, direction: data.journal.direction ?? undefined } });
      }} />}
  </>}>
    {snapshot.status === 'loading' && <Text style={s.body}>일지를 여는 중…</Text>}
    {snapshot.status === 'error' && <JournalLoadError reload={reload} />}
    {snapshot.status === 'ready' && !data && <Text style={s.body}>저장된 일지를 찾을 수 없어요.</Text>}
    {data && <>
      <Text style={s.caption}>{data.journal.courseName}</Text>
      <Text accessibilityRole="header" style={s.title}>드라이브 일지</Text>
      <JournalFact label="일시" value={driveDateTime(data.journal.started_utc_ms)} />
      <JournalFact label="방향" value={direction.visual} spoken={direction.spoken} />
      {data.journal.outcome === 'early' && <Text style={s.accent}>중간 종료</Text>}
      <JournalVehicle id={sessionId} vehicle={data.vehicle} garage={data.garage} refresh={reload} />
      <JournalSummary row={data.journal} />
      <DriveReview journal={data.journal} route={course?.route ?? emptyRoute} />
      <JournalNote id={sessionId} note={data.note} />
      <JournalTrace journal={data.journal} route={course?.route ?? emptyRoute} refresh={reload} />
      <ConfirmDeletion target="기록" message="시간과 거리, 메모, 정밀 궤적을 기기에서 함께 지웁니다."
        remove={async () => {
          await deleteJournal(sessionId);
          await clearSessionVehicle(sessionId).catch(() => undefined);
          router.dismissTo('/records');
        }} />
      <AdSlot placement="journal" />
    </>}
  </JournalPage>;
}
