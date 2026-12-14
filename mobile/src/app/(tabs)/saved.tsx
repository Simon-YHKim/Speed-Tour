import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { savedPlace } from '@/data/alerts';
import { getWindingCourse } from '@/data/winding';
import { haversineKm } from '@/geo/nearby';
import { useLastKnownPosition } from '@/geo/useLastKnownPosition';
import { useSaved } from '@/storage/useSaved';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogCourseRow } from '@/ui/CatalogCourseRow';
import { CatalogOption } from '@/ui/CatalogOption';
import { SavedFeedback } from '@/ui/SavedFeedback';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

function entryStatus(course: ReturnType<typeof savedPlace>) {
  if (!course) return '현재 카탈로그에 없는 코스';
  if (!course.entry) return '알림 가능한 진입점 없음';
  return course.alert ? '알림 가능한 진입점 있음' : '진입점 있음 · 알림 미지원';
}

export default function Saved() {
  const saved = useSaved();
  const lastPosition = useLastKnownPosition();
  const [distanceSort, setDistanceSort] = useState(false);
  const sortPosition = distanceSort ? lastPosition : null;
  const trip = saved.tripId === null ? undefined : savedPlace(saved.tripId);
  const rows = useMemo(() => {
    const items = saved.rows.filter(({ venue_id }) => venue_id !== saved.tripId).map(({ venue_id: id }) => {
      const course = savedPlace(id);
      const distance = sortPosition && course?.entry ? haversineKm(sortPosition, course.entry) : null;
      return { id, course, distance };
    });
    return sortPosition ? items.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity)) : items;
  }, [saved.rows, saved.tripId, sortPosition]);

  const empty = saved.status === 'ready' && saved.rows.length === 0;
  function courseRow(id: string, course: ReturnType<typeof savedPlace>, distance: number | null) {
    const status = entryStatus(course);
    const detail = distance === null ? status : `${status} · ${distance.toFixed(1)} km`;
    return (
      <CatalogCourseRow id={id} circuit={!getWindingCourse(id)} name={course?.name ?? id} detail={detail} unavailable={!course}
        saved={saved.savedIds.has(id)} trip={saved.tripId === id} canSetTrip={!!course?.entry}
        disabled={!saved.canEdit} onSave={saved.save} onTrip={saved.chooseTrip} />
    );
  }

  return (
    <Screen>
      <FlatList
        data={rows}
        keyExtractor={({ id }) => id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<>
          <SectionTitle>SAVED</SectionTitle>
          <Eyebrow>저장 목록</Eyebrow>
          <Title>나의 코스</Title>
          <View style={styles.header}>
            {saved.tripId !== null && courseRow(saved.tripId, trip, null)}
            {lastPosition && rows.length > 0 && (
              <View style={styles.sort}>
                <CatalogOption label="최근 저장순" selected={!sortPosition} onPress={() => setDistanceSort(false)} />
                <CatalogOption label="거리순" selected={!!sortPosition} onPress={() => setDistanceSort(true)} />
              </View>
            )}
            {!!sortPosition && rows.length > 0 && <Text style={styles.note}>마지막 위치에서 진입점까지 직선거리</Text>}
            {empty && <Text accessibilityLiveRegion="polite" style={styles.note}>아직 저장한 코스가 없어요</Text>}
            {saved.status === 'loading' && !saved.rows.length && saved.tripId === null && (
              <Text accessibilityLiveRegion="polite" style={styles.note}>저장한 코스를 불러오는 중이에요.</Text>
            )}
          </View>
        </>}
        renderItem={({ item }) => <View style={styles.row}>{courseRow(item.id, item.course, item.distance)}</View>}
      />
      <View style={styles.footer}>
        <SavedFeedback error={saved.error} writeError={saved.writeError} onRetry={saved.retry} />
        {trip?.entry && saved.status === 'ready' && (
          <View style={styles.actions}>
            <ActionButton label="목적지 길안내" onPress={() => router.push({ pathname: '/guide/[id]', params: { id: trip.id } })} />
          </View>
        )}
        <View style={styles.actions}>
          <ActionButton label="주변에서 찾기" variant={trip?.entry ? 'secondary' : 'primary'} onPress={() => router.navigate('/nearby')} />
          <ActionButton label="검색" variant="secondary" onPress={() => router.navigate('/search')} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: space.md },
  header: { margin: space.lg, gap: space.sm },
  sort: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  row: { marginHorizontal: space.lg, marginBottom: space.xs },
  note: { color: color.mutedText, fontSize: font.body },
  footer: { gap: space.xs, backgroundColor: color.topRail, paddingHorizontal: space.lg, paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  actions: { flexDirection: 'row', gap: space.sm },
});
