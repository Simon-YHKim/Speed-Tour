import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import winding from '@/data/generated/winding.json';
import { decodeRoute } from '@/data/route';
import { type Course, describeDistance, nearbyCourses, RADIUS_KM } from '@/geo/nearby';
import { kit } from '@/kit';
import { NearbyMap } from '@/nearby/NearbyMap';
import { useNearbyLocation } from '@/nearby/useNearbyLocation';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

const courses: Course[] = winding.venues.map(venue => ({
  id: venue.id, name: venue.name, region: venue.region, summary: venue.summary,
  entry: venue.entry, exit: venue.exit,
  route: decodeRoute(venue.routeE6Delta).map(([lon, lat]) => ({ lat, lon })),
}));
const centers = courses.flatMap(({ id, name, region, entry }) =>
  entry ? [{ id, name, region, point: entry }] : [],
).sort((a, b) => a.region.localeCompare(b.region, 'ko') || a.name.localeCompare(b.name, 'ko'));

export default function Nearby() {
  const { width, height } = useWindowDimensions();
  const wide = width > height || width >= 720;
  const insets = useSafeAreaInsets();
  const location = useNearbyLocation();
  const [locationRequested, setLocationRequested] = useState(false);
  const [manual, setManual] = useState<(typeof centers)[number] | null>(null);
  const [choosingCenter, setChoosingCenter] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fix = location.fix;
  const center = useMemo(() => fix ? { lat: fix.coords.latitude, lon: fix.coords.longitude } : manual?.point ?? null, [fix, manual]);
  const results = useMemo(() => center ? nearbyCourses(center, courses) : [], [center]);
  const selected = courses.find(course => course.id === selectedId);
  const proximity = results.find(result => result.course.id === selectedId);
  const centerName = fix ? (fix.approximate ? '현재 위치(대략)' : '현재 위치') : manual ? manual.name + ' 진입점' : '미선택';
  const time = location.lastReceived === null ? '—' : new Date(location.lastReceived).toLocaleTimeString('ko-KR');
  const locationHint = locationRequested ? '현재 위치 기준 거리 — · 신호 대기' : '‘현재 위치로 찾기’를 누르면 거리를 계산해요.';
  function summaryDistance(spoken = false) {
    if (!proximity) return center ? '탐색 반경 밖' : '거리 — · 신호 대기';
    return centerName + ' 기준 · ' + describeDistance(proximity.distanceKm, proximity.bearing, spoken);
  }

  function dismiss() {
    setChoosingCenter(false);
    setSelectedId(null);
  }

  return (
    <Screen>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <SectionTitle>NEARBY MAP</SectionTitle>
        <Eyebrow>거리순 · 와인딩 로드</Eyebrow>
        <Title>내 주변 코스</Title>
        <View style={[styles.content, wide && styles.columns]}>
          <View style={[styles.mapColumn, wide && styles.wideMap]}>
            <NearbyMap center={center} gps={!!fix} heading={fix?.coords.heading ?? null}
              results={results} selected={selectedId} onSelect={setSelectedId} />
            <View style={styles.info}>
              <Text style={styles.caption}>거리 기준점</Text>
              <Text style={styles.value}>{centerName}</Text>
            </View>
            <View style={styles.info}>
              <Text style={styles.caption}>마지막 위치 수신</Text>
              <Text style={styles.value}>{time}</Text>
            </View>
            {!center && <Text style={styles.note}>{locationHint}</Text>}
            {!!location.message && <Text accessibilityLiveRegion="polite" style={styles.note}>{location.message}</Text>}
            <View style={styles.actions}>
              <ActionButton label="현재 위치로 찾기" forward={false} onPress={() => {
                // A GPS search replaces the chosen entry point; it must not linger as a silent fallback.
                setManual(null);
                setLocationRequested(true);
                location.find();
              }} />
              <ActionButton label="지역 선택" variant="secondary" onPress={() => setChoosingCenter(true)} />
            </View>
          </View>
          <View style={[styles.list, wide && styles.wideList]}>
            <View style={styles.listHeader}>
              <Text accessibilityRole="header" style={styles.listTitle}>주변 와인딩</Text>
              <Text style={styles.range}>반경 {RADIUS_KM} km{center ? ` · ${results.length}곳` : ''}</Text>
            </View>
            {center && results.length === 0 && <Text style={styles.note}>반경 안에 와인딩 코스가 없어요.</Text>}
            {results.length > 0 && <Text style={styles.note}>코스 선 또는 출입 지점까지의 최단 직선거리</Text>}
            {results.map(({ course, distanceKm, bearing }) => (
              <Pressable key={course.id} accessibilityRole="button"
                accessibilityLabel={`${course.name}, ${describeDistance(distanceKm, bearing, true)}`}
                onPress={() => setSelectedId(course.id)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <View style={styles.rowText}>
                  <Text style={styles.name}>{course.name}</Text>
                  <Text style={styles.caption}>{course.region}</Text>
                </View>
                <Text style={styles.distance}>{describeDistance(distanceKm, bearing)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
      <View style={[styles.nav, { paddingBottom: insets.bottom }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="홈" style={styles.navItem}
          onPress={() => router.navigate('/explore')}>
          <Image source={kit.home} accessible={false} style={styles.navIcon} />
          <Text style={styles.navText}>홈</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="저장한 코스" style={styles.navItem}
          onPress={() => router.navigate('/saved')}>
          <Image source={kit.saved} accessible={false} style={styles.navIcon} />
          <Text style={styles.navText}>저장한 코스</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="검색·필터" style={styles.navItem}
          onPress={() => router.navigate('/search')}>
          <Image source={kit.search} accessible={false} style={styles.navIcon} />
          <Text style={styles.navText}>검색</Text>
        </Pressable>
      </View>

      <Modal visible={choosingCenter || !!selected} transparent animationType="slide" onRequestClose={dismiss}>
        <View style={[styles.backdrop, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
          <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
            <View style={styles.sheetHead}>
              <Text accessibilityRole="header" style={styles.sheetTitle}>{choosingCenter ? '지역 선택' : selected?.name}</Text>
              <Pressable accessibilityRole="button" onPress={dismiss} style={styles.close}>
                <Text style={styles.navText}>닫기</Text>
              </Pressable>
            </View>
            {choosingCenter ? <>
              <Text style={styles.sheetNote}>주변을 둘러볼 코스의 진입점을 선택하세요.</Text>
              <ScrollView style={styles.sheetScroll}>
                {centers.map(option => (
                  <Pressable key={option.id} accessibilityRole="button"
                    accessibilityLabel={`${option.region}, ${option.name} 진입점을 거리 기준점으로 선택`}
                    onPress={() => {
                      location.stop();
                      setManual(option);
                      dismiss();
                    }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                    <View style={styles.rowText}>
                      <Text style={styles.caption}>{option.region}</Text>
                      <Text style={styles.name}>{option.name} 진입점</Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </> : selected && <>
              <ScrollView style={styles.sheetScroll}>
                <Text style={styles.range}>{selected.region} · 와인딩 로드</Text>
                <Text accessibilityLabel={summaryDistance(true)} style={styles.summaryDistance}>{summaryDistance()}</Text>
                <Text style={styles.summary}>{selected.summary}</Text>
                {selected.entry && <Text style={styles.note}>진입 · {selected.entry.label}</Text>}
                {selected.exit && <Text style={styles.note}>진출 · {selected.exit.label}</Text>}
              </ScrollView>
              <View style={styles.actions}>
                <ActionButton label="와인딩 방향" onPress={() => {
                  dismiss();
                  router.push({ pathname: '/winding/[id]', params: { id: selected.id } });
                }} />
              </View>
            </>}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  body: { paddingBottom: space.lg },
  content: { marginTop: space.lg, marginHorizontal: space.lg, gap: space.xl },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  mapColumn: { gap: space.sm },
  wideMap: { flex: 1.1 },
  list: { gap: space.xs },
  wideList: { flex: 1 },
  info: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md,
    paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  caption: { color: color.mutedText, fontSize: font.secondary },
  value: { flexShrink: 1, textAlign: 'right', fontSize: font.secondary, fontWeight: '700', color: color.paper },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  note: { color: color.mutedText, fontSize: font.secondary, paddingVertical: space.xs },
  listHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    gap: space.sm, borderBottomWidth: 1, borderColor: color.line, paddingBottom: space.sm },
  listTitle: { fontSize: 18, fontWeight: '800', color: color.paper },
  range: { color: color.shared, fontSize: font.secondary, fontWeight: '700' },
  row: { minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space.md,
    paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  rowText: { flex: 1, gap: space.xs },
  name: { color: color.paper, fontWeight: '700', fontSize: font.body },
  distance: { color: color.shared, fontWeight: '700', fontSize: font.secondary, maxWidth: '45%', textAlign: 'right' },
  pressed: { backgroundColor: color.panel },
  nav: { flexDirection: 'row', backgroundColor: color.topRail, borderTopWidth: 1, borderColor: color.line },
  navItem: { flex: 1, minHeight: minTarget, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.sm },
  navIcon: { width: 20, height: 20 },
  navText: { fontSize: font.secondary, fontWeight: '700', color: color.paper },
  backdrop: { flex: 1, backgroundColor: color.ink + 'B3', justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', backgroundColor: color.base, paddingHorizontal: space.lg, paddingTop: space.sm,
    borderTopColor: color.shared, borderTopWidth: 2 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  sheetTitle: { flex: 1, color: color.paper, fontWeight: '800', fontSize: 22 },
  close: { minWidth: minTarget, minHeight: minTarget, alignItems: 'center', justifyContent: 'center' },
  sheetNote: { color: color.mutedText, fontSize: font.secondary, marginBottom: space.md },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  summaryDistance: { color: color.paper, fontSize: font.body, fontWeight: '700', marginVertical: space.sm },
  summary: { color: color.paper, fontSize: font.body, lineHeight: 24, marginBottom: space.sm },
});
