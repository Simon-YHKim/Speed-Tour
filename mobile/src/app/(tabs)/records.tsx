import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import { AdSlot } from '@/ads/AdSlot';
import { circuitHistory, type CircuitRecord } from '@/circuit/storage';
import { trackName } from '@/circuit/summary';
import { JournalLoadError } from '@/features/journal/JournalPage';
import { driveDateTime, elapsedLabel, observedDistance } from '@/features/journal/JournalSummary';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { formatDuration } from '@/format/duration';
import { GarageBanner } from '@/profile/GarageBanner';
import { emptyProfile, primaryVehicle, readProfile, readSessionVehicle } from '@/profile/store';
import { listJournals, type Journal } from '@/storage/journal';
import { getActiveSession, lastSavedUtc, type RoadSession } from '@/storage/sessions';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen } from '@/ui/Screen';
import { byMonth, clock, hours, totals, weekday } from '@/features/journal/recordList';
import { formatDistance } from '@/winding/catalog';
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
  const data = useMemo(() => records?.rows.filter(row => filter === 'all' || filter === row.mode) ?? [], [records, filter]);
  const sections = useMemo(() => byMonth(data), [data]);
  const sum = totals(data);

  return <Screen title="기록">
    <SectionList sections={sections} contentContainerStyle={styles.content} keyExtractor={row => row.session_id}
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={styles.month}>
        {section.title} · {section.data.length}회</Text>}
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
        {sum.count > 0 && <View style={styles.totals} accessible accessibilityRole="summary"
          accessibilityLabel={`${sum.count}회, ${filter === 'circuit' ? '' : `관측 거리 ${formatDistance(sum.meters / 1000)}, `}시간 ${formatDuration(sum.ms)}`}>
          <Total label="횟수" value={`${sum.count}`} unit="회" />
          {filter !== 'circuit' && <Total label="관측 거리" value={formatDistance(sum.meters / 1000).replace(/ (k?m)$/, '')}
            unit={sum.meters < 1000 ? 'm' : 'km'} />}
          <Total label="시간" value={hours(sum.ms)} unit="" />
        </View>}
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

function Total({ label, value, unit }: { label: string; value: string; unit: string }) {
  return <View style={styles.total}>
    <Text style={s.caption}>{label}</Text>
    <Text style={styles.totalValue}>{value}<Text style={styles.unit}>{unit && ` ${unit}`}</Text></Text>
  </View>;
}

/** The day of the month large, the weekday under it: the list reads as a logbook. */
function Day({ ms }: { ms: number }) {
  const d = new Date(ms);
  return <View style={styles.day}>
    <Text style={styles.dayNumber}>{d.getDate()}</Text>
    <Text style={s.caption}>{weekday(ms)}</Text>
  </View>;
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
  // An arrival is the normal end, so only the other two are worth a line of their own.
  const status = row.outcome === 'early' ? '중간 종료' : row.outcome === 'arrival' ? '도착' : '종료 지점 미확인';
  // The start time is in the label so two drives on one day read differently.
  const date = driveDateTime(row.started_utc_ms);
  const elapsed = formatDuration(row.elapsed_ms);
  const distance = observedDistance(row.distance_m);
  return <Pressable accessibilityRole="link" style={({ pressed }) => [styles.record, pressed && styles.pressed]}
    accessibilityLabel={`${row.courseName}, ${date}, ${vehicle}, ${status}, ${elapsedLabel(row)} ${elapsed}, 관측 거리 ${distance.spoken}`}
    onPress={() => router.push({ pathname: '/journal/[sessionId]', params: { sessionId: row.session_id } })}>
    <Day ms={row.started_utc_ms} />
    <View style={styles.copy}>
      <Text style={styles.place} numberOfLines={1}>{row.courseName}</Text>
      <Text style={styles.figures}>{clock(row.started_utc_ms)} · {elapsed} · {distance.visual}</Text>
      <Text style={s.caption}>{vehicle}</Text>
      {row.outcome !== 'arrival' && <Text style={styles.flag}>{status}</Text>}
    </View>
    <Text style={styles.chevron} accessible={false}>›</Text>
  </Pressable>;
}

function TrackRow({ row }: { row: CircuitRecord }) {
  const name = trackName(row.venue_id, row.layout_id);
  const references = row.laps.filter(lap => lap.reason === 'REFERENCE').length;
  const status = row.status === 'interrupted' ? '중단됨' : row.gate_id ? `임시 참고 ${references}랩` : '랩 계측 없음';
  const date = driveDateTime(row.started_utc_ms);
  return <Pressable accessibilityRole="link" style={({ pressed }) => [styles.record, pressed && styles.pressed]}
    accessibilityLabel={`${name}, ${date}, ${status}, ${elapsedLabel(row)} ${formatDuration(row.elapsed_ms)}`}
    onPress={() => router.push({ pathname: '/circuit/records', params: { sessionId: row.session_id } })}>
    <Day ms={row.started_utc_ms} />
    <View style={styles.copy}>
      <Text style={styles.place} numberOfLines={1}>{name}</Text>
      <Text style={styles.figures}>{clock(row.started_utc_ms)} · {formatDuration(row.elapsed_ms)}</Text>
      <Text style={s.accent}>{status}</Text>
    </View>
    <Text style={styles.chevron} accessible={false}>›</Text>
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
  totals: { flexDirection: 'row', gap: 1, backgroundColor: color.line, borderWidth: 1, borderColor: color.line },
  total: { flex: 1, gap: 2, padding: space.sm, backgroundColor: color.panel },
  totalValue: { color: color.paper, fontFamily: font.display, fontSize: 26, fontVariant: ['tabular-nums'] },
  unit: { color: color.mutedText, fontSize: font.secondary, fontFamily: undefined },
  month: { color: color.mutedText, fontSize: font.secondary, fontWeight: '700', marginTop: space.lg, letterSpacing: 0.5 },
  record: { flexDirection: 'row', alignItems: 'center', minHeight: 88, marginTop: space.sm, backgroundColor: color.panel,
    borderWidth: 1, borderColor: color.line },
  pressed: { opacity: 0.8 },
  day: { width: 64, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderRightWidth: 1,
    borderRightColor: color.line },
  dayNumber: { color: color.paper, fontFamily: font.display, fontSize: 30, lineHeight: 34 },
  copy: { flex: 1, paddingVertical: space.sm, paddingHorizontal: space.md, gap: 2 },
  place: { ...s.name, fontSize: 18 },
  figures: { color: color.paper, fontSize: font.secondary, fontVariant: ['tabular-nums'] },
  flag: { color: color.shared, fontSize: font.secondary, fontWeight: '700' },
  chevron: { color: color.mutedText, fontSize: 24, paddingHorizontal: space.md },
  empty: { gap: space.md, paddingVertical: space.lg },
  footer: { gap: space.md, paddingTop: space.lg },
  note: { ...s.caption, backgroundColor: color.panel, borderLeftColor: color.shared, borderLeftWidth: 3, padding: space.md },
});
