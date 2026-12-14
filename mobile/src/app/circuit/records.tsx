import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { circuitHistory, sealInterrupted, type CircuitRecord } from '@/circuit/storage';
import { lapTime, reasons, trackName } from '@/circuit/summary';
import { useDriveAction } from '@/features/drive/useDrive';
import { JournalLoadError, JournalPage } from '@/features/journal/JournalPage';
import { driveDateTime, elapsedLabel } from '@/features/journal/JournalSummary';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { formatDuration } from '@/format/duration';
import { color } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Fact, s } from '@/winding/WindingPage';

function Detail({ row, reload }: { row: CircuitRecord; reload: () => void }) {
  const action = useDriveAction();
  const first = row.laps[0];
  return <>
    <Text style={s.title}>{trackName(row.venue_id, row.layout_id)}</Text>
    <Text style={s.caption}>{driveDateTime(row.started_utc_ms)} · {row.gate_id ? '임시 계측선' : '계측 없음'}</Text>
    <Fact label={elapsedLabel(row)} value={formatDuration(row.elapsed_ms)} />
    {row.status === 'active' && <View style={s.panel}>
      <Text style={s.name}>끝내지 않은 세션이 있어요</Text>
      <Text style={s.body}>마지막 저장까지 보존합니다. 진행 중이던 랩은 중단으로 남아요.</Text>
      <ActionButton label="마지막 저장 시점에 종료" disabled={action.busy} variant="circuit"
        onPress={() => action.run(async () => {
          await sealInterrupted(row.session_id, row.revision);
          reload();
        }, '기록이 바뀌었어요. 목록에서 다시 열어 주세요.')} />
      {!!action.error && <Text accessibilityRole="alert" style={s.body}>{action.error}</Text>}
    </View>}
    {row.status === 'interrupted' && <Text style={s.caption}>중단됨 · 마지막 저장 이후의 시간 제외</Text>}
    {row.gate_id && <Fact label="출발선 첫 통과까지" value={first ? lapTime(first.start_tick_ms) : '—'} />}
    <Fact label="참고 랩" value={String(row.laps.filter(lap => lap.reason === 'REFERENCE').length)} />
    {row.laps.map(lap => <View key={lap.ordinal} style={s.panel}>
      <Fact label={'LAP ' + lap.ordinal} value={lapTime(lap.duration_ms)} />
      <Text style={[s.caption, lap.reason === 'REFERENCE' && { color: color.circuit }]}>{reasons[lap.reason] ?? lap.reason}</Text>
    </View>)}
    <Text style={s.caption}>{row.gate_id ? '임시 계측선의 기록은 개인 최고 비교에서 제외해요.' : '이 세션은 자동 랩 없이 저장했어요.'}</Text>
  </>;
}

export default function CircuitRecords() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const [id, setId] = useState(sessionId);
  const { snapshot, reload } = useJournalQuery(circuitHistory);
  const rows = snapshot.status === 'ready' ? snapshot.data : [];
  const selected = rows.find(row => row.session_id === id);
  return <JournalPage circuit section={id ? 'SESSION RESULT' : 'CIRCUIT LOG'} footer={<>
    <ActionButton label={id ? '서킷 기록' : '내 주행 기록'} variant="secondary" forward={false}
      onPress={() => id ? setId(undefined) : router.navigate('/records')} />
    <ActionButton label="서킷 선택" variant="circuit"
      onPress={() => router.push({ pathname: '/archive', params: { filter: 'circuit' } })} />
  </>}>
    {snapshot.status === 'loading' ? <Text style={s.body}>기록을 여는 중…</Text> :
      snapshot.status === 'error' ? <JournalLoadError reload={reload} /> :
      selected ? <Detail row={selected} reload={reload} /> : <>
        <Text style={s.title}>서킷 주행 기록</Text>
        {!rows.length && <Text style={s.body}>세션을 마치면 선택한 레이아웃과 경과 시간이 여기에 쌓여요.</Text>}
        {rows.map(row => <Pressable key={row.session_id} accessibilityRole="button" onPress={() => setId(row.session_id)} style={s.panel}>
          <Text style={s.caption}>{driveDateTime(row.started_utc_ms)}</Text>
          <Text style={s.name}>{trackName(row.venue_id, row.layout_id)}</Text>
          <Fact label={row.status === 'active' ? '복구하기' : row.status === 'interrupted' ? '중단됨' :
            row.gate_id ? 'GPS 참고 기록' : '계측 없음'} value={formatDuration(row.elapsed_ms)} />
        </Pressable>)}
      </>}
  </JournalPage>;
}
