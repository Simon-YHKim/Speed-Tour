import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { savedPlace } from '@/data/alerts';
import { haversineKm } from '@/geo/nearby';
import { useLastKnownPosition } from '@/geo/useLastKnownPosition';
import { useSaved } from '@/storage/useSaved';
import { art } from '@/kit';
import { color, font, mosaic, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { SaveToggle } from '@/ui/SaveToggle';
import { findCourse, isBrowseOnly, selectDirection } from '@/winding/catalog';
import { CatalogOption } from '@/ui/CatalogOption';
import { SavedFeedback } from '@/ui/SavedFeedback';
import { Screen, SectionTitle, Title } from '@/ui/Screen';

function entryStatus(course: ReturnType<typeof savedPlace>, circuit: boolean) {
  if (!course) return '현재 카탈로그에 없는 코스';
  if (!course.entry) return '자료만 보기 · 확인된 진입점 없음';
  if (circuit) return '출입구 확인';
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
    const pass = findCourse(id);
    const current = saved.tripId === id;
    const name = course?.name ?? id;
    const status = entryStatus(course, !pass);
    const detail = distance === null ? status : `${status} · ${distance.toFixed(1)} km`;
    const details = () => router.push({ pathname: pass ? '/winding/[id]' : '/circuit/[id]', params: { id } });
    const briefing = pass && !pass.reverseAllowed && !isBrowseOnly(pass) ? selectDirection(pass, 'AB') : null;
    return <View style={[styles.card, current && styles.destination]}>
      {current && <Text style={styles.destinationLabel}>현재 목적지</Text>}
      <Pressable accessibilityRole="link" accessibilityLabel={[name, detail, current && '이번 목적지'].filter(Boolean).join(', ')}
        disabled={!course} onPress={details} style={styles.photo}>
        {!!course && <Image source={pass ? mosaic.road : art.pitStraight} contentFit="cover" accessible={false} style={StyleSheet.absoluteFill} />}
        <View style={styles.overlay}>
          {!!course && <Text style={styles.kind}>{pass ? 'WINDING' : 'CIRCUIT'}</Text>}
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.caption}>{detail}</Text>
        </View>
      </Pressable>
      <View style={styles.buttons}>
        {course && <ActionButton label={briefing ? '브리핑' : pass ? '코스 보기' : '서킷 보기'} forward={false}
          onPress={briefing ? () => router.push({ pathname: '/winding/[id]/briefing', params: briefing.params }) : details} />}
        {(course?.entry || current) && <CatalogOption label={current ? '목적지 해제' : '이번 목적지로'}
          accessibilityLabel={name + (current ? ' 목적지 해제' : ' 이번 목적지로')} disabled={!saved.canEdit}
          onPress={() => void saved.chooseTrip(current ? null : id)} />}
        <SaveToggle courseName={name} saved={saved.savedIds.has(id)} disabled={!saved.canEdit}
          onChange={on => void saved.save(id, on)} />
      </View>
      {current && course?.entry && saved.status === 'ready' && <View style={styles.buttons}>
        <ActionButton label={pass ? '진입점 방향' : '출입구 방향'} variant="secondary"
          onPress={() => router.push({ pathname: '/guide/[id]', params: { id } })} />
      </View>}
    </View>;
  }

  return (
    <Screen title="저장">
      <FlatList
        data={rows}
        keyExtractor={({ id }) => id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<>
          <SectionTitle>PLACES FOR LATER</SectionTitle>
          <Title>저장한 장소</Title>
          <View style={styles.header}>
            <Text style={styles.note}>저장은 여러 곳, 목적지는 한 곳.</Text>
            {saved.tripId !== null ? courseRow(saved.tripId, trip, null) : saved.status === 'ready' &&
              <View style={[styles.destination, { padding: space.md }]}>
                <Text style={styles.caption}>현재 목적지</Text>
                <Text style={styles.note}>아직 정하지 않았어요</Text>
              </View>}
            {lastPosition && rows.length > 1 && (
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
      {(empty || saved.error || saved.writeError) && <View style={styles.footer}>
        <SavedFeedback error={saved.error} writeError={saved.writeError} onRetry={saved.retry} />
        {empty && <View style={styles.actions}>
          <ActionButton label="주변에서 찾기" onPress={() => router.navigate('/explore')} />
          <ActionButton label="검색" variant="secondary" onPress={() => router.navigate('/search')} />
        </View>}
      </View>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderColor: color.line, borderWidth: 1 },
  destination: { borderColor: color.shared, borderWidth: 1, gap: space.xs },
  destinationLabel: { color: color.shared, fontSize: font.secondary, margin: space.sm },
  photo: { minHeight: 140, justifyContent: 'flex-end', backgroundColor: color.panel },
  overlay: { padding: space.sm, backgroundColor: 'rgba(12,17,26,0.64)' },
  kind: { fontFamily: font.display, fontSize: 21, color: color.paper },
  name: { fontWeight: '800', fontSize: 24, color: color.paper },
  caption: { fontSize: font.secondary, color: color.mutedText },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, padding: space.sm },
  list: { paddingBottom: space.md },
  header: { margin: space.lg, gap: space.sm },
  sort: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  row: { marginHorizontal: space.lg, marginBottom: space.md },
  note: { color: color.mutedText, fontSize: font.body },
  footer: { gap: space.xs, backgroundColor: color.topRail, paddingHorizontal: space.lg, paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  actions: { flexDirection: 'row', gap: space.sm },
});
