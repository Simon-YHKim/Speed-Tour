import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { trackFor } from '@/archive/catalog';
import { CircuitPage } from '@/circuit/CircuitPage';
import { point } from '@/circuit/run';
import { circuitHistory, sealInterrupted, type CircuitRecord } from '@/circuit/storage';
import { lapTime, reasons, trackName } from '@/circuit/summary';
import { useDriveAction } from '@/features/drive/useDrive';
import { HudMap } from '@/features/drive/HudMap';
import { JournalLoadError } from '@/features/journal/JournalPage';
import { driveDateTime, elapsedLabel } from '@/features/journal/JournalSummary';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { formatDuration } from '@/format/duration';
import { readSessionVehicle } from '@/profile/store';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Fact, s } from '@/winding/WindingPage';

function Detail({ row, reload, reviewing }: { row: CircuitRecord; reload: () => void; reviewing: boolean }) {
  const action = useDriveAction();
  const first = row.laps[0];
  const references = row.laps.filter(lap => lap.reason === 'REFERENCE').length;
  const track = row.venue_id && row.layout_id ? trackFor(row.venue_id, row.layout_id) : null;
  const name = trackName(row.venue_id, row.layout_id);
  const { snapshot } = useJournalQuery(useCallback(() => readSessionVehicle(row.session_id), [row.session_id]));
  return <>
    <Text style={s.accent}>{row.status === 'active' ? '미완료 기록' :
      row.status === 'interrupted' ? '중단된 세션' : '서킷 세션을 저장했어요'}</Text>
    <Text style={s.title}>{name}</Text>
    <Text style={s.caption}>{driveDateTime(row.started_utc_ms)}</Text>
    {snapshot.status === 'ready' && snapshot.data && <Fact label="당시 차량" value={snapshot.data.name} />}
    {track && <HudMap course={{ name, route: track.coords.map(point), entry: null, exit: null }}
      position={null} circuit={track.direction} height={150} reverse={false} />}
    <View style={s.row}>
      <View style={styles.tile}>
        <Text style={s.caption}>{elapsedLabel(row)}</Text>
        <Text style={styles.time}>{formatDuration(row.elapsed_ms)}</Text>
      </View>
      <View style={styles.tile}>
        <Text style={s.caption}>계측 상태</Text>
        <Text style={s.name}>{row.gate_id ? '임시 참고 기록' : '랩 계측 안 함'}</Text>
      </View>
    </View>
    {row.status === 'active' && <View style={s.panel}>
      <Text style={s.name}>끝내지 않은 세션이 있어요</Text>
      <Fact label="마지막 저장" value={driveDateTime(row.started_utc_ms + row.elapsed_ms)} />
      <Text style={s.body}>마지막 저장까지 보존합니다. 진행 중이던 랩은 중단으로 남아요.</Text>
      {reviewing ? <Text style={s.caption}>세션 종료 화면으로 돌아가 같은 기록을 다시 저장하세요.</Text> :
        <ActionButton label="마지막 저장 시점에 종료" disabled={action.busy} variant="circuit"
        onPress={() => action.run(async () => {
          await sealInterrupted(row.session_id, row.revision);
          reload();
        }, '기록이 바뀌었어요. 목록에서 다시 열어 주세요.')} />}
      {!!action.error && <Text accessibilityRole="alert" style={s.body}>{action.error}</Text>}
    </View>}
    {row.status === 'interrupted' && <Text style={s.caption}>중단됨 · 마지막 저장 이후의 시간 제외</Text>}
    {row.gate_id && <>
      <Text style={s.caption}>임시 계측선의 기록은 개인 최고 비교에서 제외해요.</Text>
      <Fact label="출발선 첫 통과까지" value={first ? lapTime(first.start_tick_ms) : '—'} />
      <Fact label="참고 랩" value={String(references)} />
      <Fact label="제외 랩" value={String(row.laps.length - references)} />
    </>}
    {row.laps.map(lap => <View key={lap.ordinal} style={s.panel}>
      <Fact label={'LAP ' + lap.ordinal} value={lapTime(lap.duration_ms)} />
      <Text style={[s.caption, lap.reason === 'REFERENCE' && { color: color.circuit }]}>{reasons[lap.reason] ?? lap.reason}</Text>
    </View>)}
  </>;
}

export default function CircuitRecords() {
  const { sessionId, review } = useLocalSearchParams<{ sessionId?: string; review?: string }>();
  const [id, setId] = useState(sessionId);
  const { snapshot, reload } = useJournalQuery(circuitHistory);
  const rows = snapshot.status === 'ready' ? snapshot.data : [];
  const selected = rows.find(row => row.session_id === id);
  // A failed save is still owned by the live controller. Never seal its checkpoint here.
  const reviewing = review === '1';
  const back = () => router.canGoBack() ? router.back() : router.replace('/records');
  return <CircuitPage title={id ? '세션 결과' : '서킷 기록'} section={id ? 'SESSION RESULT' : 'CIRCUIT LOG'}
    onBack={() => id && !reviewing ? setId(undefined) : back()}
    footer={reviewing ? <ActionButton label="세션 종료 화면으로" forward={false} onPress={back} /> : <>
    <ActionButton label={id ? '서킷 기록' : '내 주행 기록'} variant="secondary" forward={false}
      onPress={() => id ? setId(undefined) : router.navigate('/records')} />
    <ActionButton label="서킷 선택" variant="circuit"
      onPress={() => router.push({ pathname: '/archive', params: { filter: 'circuit' } })} />
  </>}>
    {snapshot.status === 'loading' ? <Text style={s.body}>기록을 여는 중…</Text> :
      snapshot.status === 'error' ? <JournalLoadError reload={reload} /> :
      selected ? <Detail row={selected} reload={reload} reviewing={reviewing} /> :
      reviewing ? <Text style={s.body}>복구할 기록을 찾을 수 없어요.</Text> : <>
        <Text style={s.title}>서킷 주행 기록</Text>
        {!rows.length && <Text style={s.body}>세션을 마치면 선택한 레이아웃과 경과 시간이 여기에 쌓여요.</Text>}
        {rows.map(row => <Pressable key={row.session_id} accessibilityRole="button" onPress={() => setId(row.session_id)} style={s.panel}>
          <Text style={s.caption}>{driveDateTime(row.started_utc_ms)}</Text>
          <Text style={s.name}>{trackName(row.venue_id, row.layout_id)}</Text>
          <Fact label={row.status === 'active' ? '복구하기' : row.status === 'interrupted' ? '중단됨' :
            row.gate_id ? 'GPS 참고 기록' : '계측 없음'} value={formatDuration(row.elapsed_ms)} />
        </Pressable>)}
      </>}
  </CircuitPage>;
}

const styles = StyleSheet.create({
  tile: { flex: 1, padding: space.md, gap: space.sm, borderWidth: 1, borderColor: color.line,
    justifyContent: 'space-between', backgroundColor: color.panel },
  time: { fontFamily: font.display, fontSize: 32, color: color.paper },
});
