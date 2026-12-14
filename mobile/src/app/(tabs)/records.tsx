import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { AdSlot } from '@/ads/AdSlot';
import { circuitHistory, type CircuitRecord } from '@/circuit/storage';
import { trackName } from '@/circuit/summary';
import { JournalLoadError } from '@/features/journal/JournalPage';
import { driveDate, driveDateTime, elapsedLabel, observedDistance } from '@/features/journal/JournalSummary';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { formatDuration } from '@/format/duration';
import { art } from '@/kit';
import { GarageBanner } from '@/profile/GarageBanner';
import { emptyProfile, primaryVehicle, readProfile, readSessionVehicle } from '@/profile/store';
import { listJournals, type Journal } from '@/storage/journal';
import { getActiveSession, lastSavedUtc, type RoadSession } from '@/storage/sessions';
import { color, font, minTarget, mosaic, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen } from '@/ui/Screen';
import { s } from '@/winding/WindingPage';

const tabs = [['all', '전체'], ['road', '공도 일지'], ['circuit', '서킷']] as const;
type Filter = typeof tabs[number][0];

async function loadRecords() {
  const [journals, circuits, active, profile] = await Promise.all([
    listJournals(), circuitHistory(), getActiveSession(), readProfile().catch(() => emptyProfile()),
  ]);
  const rows = [...journals, ...circuits.filter(row => row.status !== 'active')]
    .sort((a, b) => b.started_utc_ms - a.started_utc_ms);
  return { rows, active, profile };
}

export default function Records() {
  const [filter, setFilter] = useState<Filter>('all');
  const { snapshot, reload } = useJournalQuery(loadRecords);
  const records = snapshot.status === 'ready' ? snapshot.data : null;
  const profile = records?.profile;
  const data = records?.rows.filter(row => filter === 'all' || filter === row.mode) ?? [];

  return <Screen title="기록">
    <FlatList data={data} contentContainerStyle={styles.content} keyExtractor={row => row.session_id}
      ListHeaderComponent={<View style={styles.header}>
        {records?.active && <Recovery row={records.active} />}
        <View style={styles.intro}>
          <Text style={styles.eyebrow}>YOUR JOURNEYS</Text>
          <Text accessibilityRole="header" style={s.title}>남긴 여정</Text>
          <Text style={s.caption}>다녀온 장소와 그날의 기억.</Text>
        </View>
        {profile && <Pressable accessibilityRole="link"
          accessibilityLabel={`드라이버 카드, ${profile.nickname || '내 차량'}, ${primaryVehicle(profile)?.name ?? '차량 등록'}`}
          style={({ pressed }) => pressed && { opacity: 0.8 }} onPress={() => router.push('/profile')}>
          <GarageBanner profile={profile} link />
        </Pressable>}
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map(([id, label]) => <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label}
            accessibilityState={{ selected: id === filter }} onPress={() => setFilter(id)}
            style={[styles.tab, id === filter && styles.selectedTab]}>
            <Text style={[styles.tabLabel, id === filter && styles.selectedLabel]}>{label}</Text>
          </Pressable>)}
        </View>
      </View>}
      renderItem={({ item }) => 'courseName' in item ? <RoadRow row={item} /> : <TrackRow row={item} />}
      ListEmptyComponent={
        snapshot.status === 'error' ? <JournalLoadError reload={reload} /> :
          snapshot.status === 'loading' ? <Text style={s.body}>기록을 여는 중…</Text> : <View style={styles.empty}>
            <Text style={s.name}>{filter === 'circuit' ? '저장된 서킷 세션이 없어요' : '아직 기록이 없어요'}</Text>
            {filter !== 'circuit' && <>
              <Text style={s.body}>고갯길 진입점에서 정차한 뒤 일지를 시작하면 시간과 거리가 여기에 쌓여요.</Text>
              <ActionButton label="와인딩 고르기" onPress={() => router.navigate('/winding')} />
            </>}
          </View>
      }
      ListFooterComponent={<View style={styles.footer}>
        {filter !== 'circuit' && <Text style={styles.note}>공도에서는 방문한 장소와 그날의 기억을 남깁니다.</Text>}
        {filter !== 'road' && <ActionButton label="서킷 기록" variant="secondary" onPress={() => router.push('/circuit/records')} />}
        <AdSlot placement="records" />
      </View>}
    />
  </Screen>;
}

function Recovery({ row }: { row: RoadSession }) {
  const circuit = row.mode === 'circuit';
  const saved = circuit ? row.started_utc_ms + row.elapsed_ms : lastSavedUtc(row);
  return <View style={s.panel}>
    <Text style={s.name}>{circuit ? '서킷 · 미완료 세션' : '공도 · 미완료 기록'}</Text>
    <Text style={s.caption}>마지막 저장 · {driveDateTime(saved)}</Text>
    <ActionButton label={circuit ? '서킷 기록 복구' : '주행 복구'}
      onPress={() => router.push(circuit ? { pathname: '/circuit/records', params: { sessionId: row.session_id } } : '/recovery')} />
  </View>;
}

// Read snapshots only for visible rows. The current garage may have changed since the drive.
function RoadRow({ row }: { row: Journal }) {
  const load = useCallback(() => readSessionVehicle(row.session_id), [row.session_id]);
  const { snapshot } = useJournalQuery(load);
  const vehicle = snapshot.status === 'ready' ? snapshot.data?.name ?? '차량 미지정'
    : snapshot.status === 'loading' ? '차량 확인 중' : '차량 정보 없음';
  const status = row.outcome === 'early' ? '중간 종료' : row.outcome === 'arrival' ? '일지 저장' : '종료 지점 미확인';
  const date = driveDate(row.started_utc_ms);
  const elapsed = formatDuration(row.elapsed_ms);
  const distance = observedDistance(row.distance_m);
  return <Pressable accessibilityRole="link" style={styles.record}
    accessibilityLabel={`${row.courseName}, ${date}, ${vehicle}, ${status}, ${elapsedLabel(row)} ${elapsed}, 관측 거리 ${distance.spoken}`}
    onPress={() => router.push({ pathname: '/journal/[sessionId]', params: { sessionId: row.session_id } })}>
    <Image source={mosaic.road} style={styles.photo} contentFit="cover" accessible={false} />
    <View style={styles.copy}>
      <Text style={styles.place}>{row.courseName}</Text>
      <Text style={s.caption}>{date}</Text>
      <Text style={s.caption}>{vehicle}</Text>
      <Text style={s.accent}>{status}</Text>
    </View>
  </Pressable>;
}

function TrackRow({ row }: { row: CircuitRecord }) {
  const name = trackName(row.venue_id, row.layout_id);
  const references = row.laps.filter(lap => lap.reason === 'REFERENCE').length;
  const status = row.status === 'interrupted' ? '중단됨' : row.gate_id ? `임시 참고 ${references}랩` : '랩 계측 없음';
  const date = driveDate(row.started_utc_ms);
  return <Pressable accessibilityRole="link" style={styles.record} accessibilityLabel={`${name}, ${date}, ${status}`}
    onPress={() => router.push({ pathname: '/circuit/records', params: { sessionId: row.session_id } })}>
    <Image source={art.pitStraight} style={styles.photo} contentFit="cover" accessible={false} />
    <View style={styles.copy}>
      <Text style={styles.place}>{name}</Text>
      <Text style={s.caption}>{date}</Text>
      <Text style={s.caption}>{elapsedLabel(row)} {formatDuration(row.elapsed_ms)}</Text>
      <Text style={s.accent}>{status}</Text>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.md, paddingVertical: space.lg },
  header: { gap: space.md },
  intro: { gap: space.xs, marginBottom: space.xs },
  eyebrow: { color: color.paper, fontFamily: font.display, fontSize: 20 },
  tabs: { flexDirection: 'row', borderWidth: 1, borderColor: color.line, backgroundColor: color.line, gap: 1 },
  tab: { flex: 1, minHeight: minTarget, minWidth: minTarget, padding: space.xs, alignItems: 'center',
    justifyContent: 'center', backgroundColor: color.base },
  selectedTab: { backgroundColor: color.shared },
  tabLabel: { ...s.name, fontSize: font.secondary, textAlign: 'center' },
  selectedLabel: { color: color.ink },
  record: { flexDirection: 'row', minHeight: 114, marginTop: space.sm, backgroundColor: color.panel,
    borderWidth: 1, borderColor: color.line },
  copy: { flex: 1, padding: space.md, gap: space.xs },
  photo: { width: '29%', maxWidth: 150, alignSelf: 'stretch' },
  place: { ...s.name, fontSize: 19 },
  empty: { gap: space.md, paddingVertical: space.lg },
  footer: { gap: space.md, paddingTop: space.lg },
  note: { ...s.caption, backgroundColor: color.panel, borderLeftColor: color.shared, borderLeftWidth: 3, padding: space.md },
});
