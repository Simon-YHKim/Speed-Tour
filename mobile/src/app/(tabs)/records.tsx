import { router } from 'expo-router';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import { AdSlot } from '@/ads/AdSlot';
import { JournalLoadError } from '@/features/journal/JournalPage';
import { driveDate, driveDateTime, elapsedLabel, observedDistance } from '@/features/journal/JournalSummary';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { formatDuration } from '@/format/duration';
import { emptyProfile, primaryVehicle, readProfile, vehicleSpec, type Profile } from '@/profile/store';
import { listJournals, type Journal } from '@/storage/journal';
import { getActiveSession, lastSavedUtc, type RoadSession } from '@/storage/sessions';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen, SectionTitle } from '@/ui/Screen';
import { s } from '@/winding/WindingPage';

type DateSection = { title: string; data: Journal[] };

async function loadRecords() {
  const [rows, active, profile] = await Promise.all([listJournals(), getActiveSession(),
    readProfile().catch(() => emptyProfile())]);
  const dates = new Map<string, DateSection>();
  for (const row of rows) {
    const title = driveDate(row.started_utc_ms);
    const section = dates.get(title);
    if (section) section.data.push(row);
    else dates.set(title, { title, data: [row] });
  }
  return { sections: [...dates.values()], active, profile };
}

export default function Records() {
  const { snapshot, reload } = useJournalQuery(loadRecords);
  const records = snapshot.status === 'ready' ? snapshot.data : null;

  return <Screen>
    <SectionTitle>LOGBOOK</SectionTitle>
    <SectionList sections={records?.sections ?? []} contentContainerStyle={styles.content}
      keyExtractor={row => row.session_id} stickySectionHeadersEnabled={false}
      ListHeaderComponent={<RecordsHeader active={records?.active} profile={records?.profile} />}
      renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={styles.date}>{section.title}</Text>}
      renderItem={({ item }) => <RecordRow row={item} />}
      ListEmptyComponent={
        snapshot.status === 'error' ? <JournalLoadError reload={reload} /> :
          snapshot.status === 'loading' ? <Text style={s.body}>기록을 여는 중…</Text> : <View style={styles.empty}>
            <Text style={s.name}>아직 기록이 없어요</Text>
            <Text style={s.body}>고갯길 진입점에서 정차한 뒤 일지를 시작하면 시간과 거리가 여기에 쌓여요.</Text>
            <ActionButton label="와인딩 고르기" variant="winding" onPress={() => router.navigate('/winding')} />
          </View>
      }
    />
  </Screen>;
}

function RecordsHeader({ active, profile }: { active?: RoadSession | null; profile?: Profile }) {
  return <View style={styles.header}>
    {profile && <DriverCardLink profile={profile} />}
    {!!active && <View style={s.panel}>
      <ActionButton label="주행 복구" variant="winding" onPress={() => router.push(active.mode === 'circuit' ? '/circuit/records' : '/recovery')} />
      <Text style={s.caption}>마지막 저장 · {driveDateTime(active.mode === 'circuit' ? active.started_utc_ms + active.elapsed_ms : lastSavedUtc(active))}</Text>
    </View>}
    <View>
      <Text style={s.caption}>이 기기(와 기기 백업)에 저장</Text>
      <Text accessibilityRole="header" style={s.title}>내 주행 기록</Text>
    </View>
    <View style={s.row} accessibilityRole="tablist">
      <Pressable accessibilityRole="tab" accessibilityLabel="서킷 기록" onPress={() => router.push('/circuit/records')}
        accessibilityState={{ selected: false }} style={styles.tab}>
        <Text style={[s.name, { color: color.circuit }]}>서킷</Text>
      </Pressable>
      <View accessible accessibilityRole="tab" accessibilityLabel="와인딩"
        accessibilityState={{ selected: true }} style={[styles.tab, styles.selectedTab]}>
        <Text style={s.accent}>와인딩</Text>
      </View>
    </View>
    <AdSlot placement="records" />
  </View>;
}

function DriverCardLink({ profile }: { profile: Profile }) {
  const vehicle = primaryVehicle(profile);
  const name = profile.nickname || '드라이버 카드';
  const line = vehicle ? `${vehicle.name} · ${vehicleSpec(vehicle)}` : '내 차를 등록해 보세요';
  return <Pressable accessibilityRole="link" accessibilityLabel={`드라이버 카드, ${name}, ${line}`}
    style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]} onPress={() => router.push('/profile')}>
    <Text style={styles.cardLabel}>DRIVER CARD</Text>
    <Text style={s.name}>{name}</Text>
    <Text style={s.caption}>{line}</Text>
  </Pressable>;
}

function RecordRow({ row }: { row: Journal }) {
  const status = row.status === 'interrupted' || row.outcome === 'early' ? '중단' : '완료';
  const elapsed = formatDuration(row.elapsed_ms);
  const distance = observedDistance(row.distance_m);
  const label = elapsedLabel(row);
  return <Pressable accessibilityRole="link"
    accessibilityLabel={`${row.courseName}, ${status}, ${label} ${elapsed}, 관측 거리 ${distance.spoken}`}
    style={styles.record} onPress={() => router.push({ pathname: '/journal/[sessionId]', params: { sessionId: row.session_id } })}>
    <View style={styles.recordLine}>
      <Text style={styles.courseName}>{row.courseName}</Text>
      <Text style={s.accent}>{status}</Text>
    </View>
    <Text style={s.caption}>{label} {elapsed} · {distance.visual}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, paddingVertical: space.lg },
  header: { gap: space.md, paddingBottom: space.md },
  tab: {
    flex: 1, minHeight: minTarget, minWidth: minTarget, padding: space.xs, alignItems: 'center',
    justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line,
  },
  selectedTab: { borderColor: color.winding },
  date: { ...s.caption, marginTop: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: color.line },
  record: {
    minHeight: minTarget, minWidth: minTarget, justifyContent: 'center', gap: space.xs,
    paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line,
  },
  recordLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  courseName: { ...s.name, flexShrink: 1 },
  empty: { gap: space.md, paddingVertical: space.lg },
  card: { minHeight: minTarget, gap: space.xs, padding: space.md, backgroundColor: color.panel,
    borderWidth: 1, borderColor: color.shared },
  cardLabel: { color: color.shared, fontFamily: font.display, fontSize: font.secondary, letterSpacing: 2 },
});
