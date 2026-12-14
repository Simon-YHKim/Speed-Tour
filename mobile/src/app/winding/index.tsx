import { router } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RADIUS_KM } from '@/geo/nearby';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { listJournals } from '@/storage/journal';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen } from '@/ui/Screen';
import { endpointStatus, formatDistance, isBrowseOnly, listCourses, sourceBadges, type WindingCourse } from '@/winding/catalog';
import { CourseMap } from '@/winding/CourseMap';
import { useWindingLocation } from '@/winding/useWindingLocation';
import { Choice, s } from '@/winding/WindingPage';

/** Courses that allow a drive journal: the denominator of the collection line. */
const journalIds = listCourses(null).flatMap(({ course }) => isBrowseOnly(course) ? [] : [course.id]);

async function loadDriven() {
  return new Set((await listJournals()).flatMap(row => row.venue_id ? [row.venue_id] : []));
}

const CourseRow = memo(function CourseRow({ course, distanceKm, driven }: { course: WindingCourse; distanceKm: number | null; driven: boolean }) {
  const badges = sourceBadges(course.sourceTags);
  if (isBrowseOnly(course)) badges.push('자료만 보기');
  if (driven) badges.unshift('일지 있음');
  const details = [course.region, course.km == null ? null : `${course.km} km`, endpointStatus(course)].filter(Boolean);
  const distance = distanceKm == null ? null : `코스까지 ${formatDistance(distanceKm)}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={[course.name, ...details, ...badges, distance].filter(Boolean).join(', ')}
    onPress={() => router.push({ pathname: '/winding/[id]', params: { id: course.id } })}
    style={({ pressed }) => [styles.card, pressed && { backgroundColor: color.panel }]}>
    <CourseMap course={course} small />
    <View style={styles.info}>
      <Text style={s.name}>{course.name}</Text>
      <Text style={s.caption}>{details.join(' · ')}</Text>
      <View style={styles.badges}>{badges.map(badge => <Text key={badge} style={styles.badge}>{badge}</Text>)}</View>
      {distance && <Text style={s.accent}>{distance}</Text>}
    </View>
  </Pressable>;
});

export default function WindingCourses() {
  const insets = useSafeAreaInsets();
  const { fix, message, requestLocation } = useWindingLocation();
  const [mode, setMode] = useState<'nearby' | 'all'>('nearby');
  const nearby = mode === 'nearby' && !!fix;
  const latitude = fix?.coords.latitude, longitude = fix?.coords.longitude;
  const { snapshot } = useJournalQuery(loadDriven);
  const driven = snapshot.status === 'ready' ? snapshot.data : null;
  const rows = useMemo(() => listCourses(nearby && latitude != null && longitude != null
    ? { lat: latitude, lon: longitude } : null), [nearby, latitude, longitude]);
  return <Screen winding title="와인딩 코스" onBack={() => router.canGoBack() ? router.back() : router.replace('/explore')}>
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={s.eyebrow}>WINDING / ROUTES</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="검색" style={styles.search} onPress={() => router.push('/search')}>
        <Text style={s.accent}>검색</Text>
      </Pressable>
    </View>
    <FlatList data={rows} keyExtractor={item => item.course.id}
      contentContainerStyle={styles.list} extraData={driven}
      renderItem={({ item }) => <CourseRow {...item} driven={!!driven?.has(item.course.id)} />}
      ListHeaderComponent={<View style={styles.filters}>
        {driven && <Text style={s.accent} accessibilityRole="summary">{journalIds.some(id => driven.has(id))
          ? `일지 가능 ${journalIds.length}곳 중 ${journalIds.filter(id => driven.has(id)).length}곳의 일지를 남겼어요`
          : '아직 일지를 남긴 고갯길이 없어요'}</Text>}
        <View style={s.row} accessibilityRole="radiogroup" accessibilityLabel="코스 범위">
          <Choice label="근처" selected={nearby} disabled={!fix} onPress={() => setMode('nearby')} />
          <Choice label="전체" selected={!nearby} onPress={() => setMode('all')} />
        </View>
        {!fix && <View style={styles.location}>
          <View style={styles.info}><Text style={s.name}>위치 없음</Text>
            {!!message && <Text style={s.caption}>{message}</Text>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="현재 위치로 찾기" style={styles.search}
            onPress={() => { setMode('nearby'); void requestLocation(); }}>
            <Text style={s.accent}>현재 위치로 찾기</Text>
          </Pressable>
        </View>}
        <Text style={s.caption}>{nearby ? `${RADIUS_KM} km 이내 · 가까운 순` : '전체 와인딩'} · {rows.length}곳</Text>
      </View>}
      ListEmptyComponent={<Text style={s.body}>{RADIUS_KM} km 안에 와인딩 코스가 없어요. 전체 목록에서 골라 보세요.</Text>} />
    <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.sm) }]}>
      <ActionButton label="탐색으로" variant="secondary" forward={false} onPress={() => router.navigate('/explore')} />
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginHorizontal: space.lg, marginTop: space.sm },
  search: { minWidth: minTarget, minHeight: minTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  filters: { gap: space.md, paddingVertical: space.md },
  location: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderLeftWidth: 2,
    borderColor: color.line, paddingLeft: space.md },
  card: { minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  info: { flex: 1, gap: space.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  badge: { color: color.winding, fontSize: font.secondary, borderColor: color.line, borderWidth: 1,
    paddingHorizontal: space.sm, paddingVertical: 1 },
});
