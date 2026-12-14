import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { art, kit } from '@/kit';
import { ActionButton } from '@/ui/ActionButton';
import { describeDistance } from '@/geo/nearby';
import { MissionMap } from '@/nearby/MissionMap';
import { missionKind, missionVenues, nearbyMissions, type Mission, type MissionResult } from '@/nearby/missions';
import { useNearbyLocation } from '@/nearby/useNearbyLocation';
import { featuredMission, TodayCard } from '@/nearby/TodayCard';
import { useSaved } from '@/storage/useSaved';
import { color, font, minTarget, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';


const preview = { lat: 37.5665, lon: 126.978 };
const mapSpans = [16, 38, 100];
const filters = [['all', '전체'], ['winding', '와인딩'], ['circuit', '서킷']] as const;
const regions = [...missionVenues].sort((a, b) => Number(b.country === '한국') - Number(a.country === '한국')
  || Number(b.kind === 'winding') - Number(a.kind === 'winding')
  || a.region.localeCompare(b.region, 'ko') || a.name.localeCompare(b.name, 'ko'));
const suggestions = ['SS1', 'SS2', 'SS11'].map(id => regions.find(place => place.id === id)!);
type Sheet = 'region' | MissionResult[] | null;

export default function Explore() {
  const saved = useSaved();
  const [selected, setSelected] = useState<string | null>(null);
  const [manual, setManual] = useState<Mission | null>(null);
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('all');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [query, setQuery] = useState('');
  const matches = useMemo(() => regions.filter(r => [r.name, r.region, r.country].some(s =>
    s.toLowerCase().replace(/\s/g, '').includes(query.toLowerCase().replace(/\s/g, '')))), [query]);
  const [zoom, setZoom] = useState(1);
  const location = useNearbyLocation(manual === null);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const fix = location.fix;
  const center = useMemo(() => manual?.point ?? (fix ? { lat: fix.coords.latitude, lon: fix.coords.longitude } : null), [fix, manual]);
  const nearby = useMemo(() => center ? nearbyMissions(center) : [], [center]);
  const results = useMemo(() => nearby.filter(({ venue }) => filter === 'all' || venue.kind === filter), [filter, nearby]);
  const basis = manual ? `${manual.name} 기준` : fix ? (fix.approximate ? '대략적 현재 위치 기준' : '현재 위치 기준') : '위치 선택 전 · 서울 지도';

  const featured = featuredMission(results, selected, saved.tripId);
  const wide = width >= 700 && width > height;
  const mapHeight = wide ? Math.max(210, height - insets.top - insets.bottom - 185)
    : Math.min(480, Math.max(205, height - insets.top - insets.bottom - (featured ? 482 : 427)));
  function chooseRegion(venue: Mission) {
    location.stop();
    setSelected(venue.id);
    setManual(venue);
    setFilter('all');
    setSheet(null);
  }
  function openPicker() { setQuery(''); setSheet('region'); }

  function select(venue: Mission) {
    setSheet(null);
    setSelected(venue.id);
  }

  return <View style={{ flex: 1, backgroundColor: color.base, paddingLeft: insets.left, paddingRight: insets.right, paddingTop: insets.top }}>
    <View style={styles.bar}>
      <Pressable accessibilityRole="button" accessibilityLabel="지역 선택" style={styles.location} onPress={openPicker}>
        <Image source={require('../../../assets/brand/mark.png')} contentFit="contain" style={styles.brand} accessible={false} />
        <Text style={styles.basis} numberOfLines={1}>{basis}</Text>
        <Text style={styles.name}>⌄</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="현재 위치" style={styles.icon}
        onPress={() => { setManual(null); setSelected(null); void location.find(); }}>
        <Image source={kit.gps} contentFit="contain" style={styles.mark} accessible={false} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="코스 검색" style={styles.icon} onPress={() => router.push('/search')}>
        <Image source={kit.search} contentFit="contain" style={styles.mark} accessible={false} />
      </Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.body}>
      <View style={wide && styles.wide}>
        <View style={wide && styles.half}>
          <MissionMap center={center ?? preview} active={center !== null} results={results} spanKm={mapSpans[zoom]}
            highlighted={featured?.venue.id} height={mapHeight} onZoom={delta => setZoom(current =>
              Math.max(0, Math.min(mapSpans.length - 1, current + delta)))}
            onSelect={group => group.length === 1 ? select(group[0].venue) : setSheet(group)} />
          {center && <View style={styles.filters}>
            {filters.map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={label}
              accessibilityState={{ selected: filter === id }} style={[styles.tab, filter === id && styles.chosen]}
              onPress={() => { setSelected(null); setFilter(id); }}>
              <Text style={[styles.name, filter === id && { color: color.shared }]}>{label}</Text>
            </Pressable>)}
            <Pressable accessibilityRole="button" accessibilityLabel="주변 목록" style={styles.count} onPress={() => { setQuery(''); setSheet(results); }}>
              <Text style={styles.range}>50 km · {results.length}곳  ›</Text>
            </Pressable>
          </View>}
        </View>
        <View style={wide && styles.half}>
          {featured ? <TodayCard result={featured} referenceId={manual?.id} saved={saved} selected={featured.venue.id === selected}
            approximate={!manual && !!fix?.approximate} /> : <View style={styles.empty}>
            <Image source={art.mountainPass} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
            <View style={styles.shade}>
              <Text style={styles.heading}>{center ? '조금 더 멀리 볼까요?' : '오늘은 어디로 갈까요?'}</Text>
              <Text accessibilityLiveRegion="polite" style={styles.hint}>{location.message || (center
                ? '50 km 안에 표시할 장소가 없어요.' : '위치 권한 없이도 코스를 골라볼 수 있어요.')}</Text>
              {!center && <View style={styles.shortcuts}>
                {suggestions.map(venue => <CatalogOption key={venue.id} label={venue.name}
                  accessibilityLabel={venue.name + ' 기준으로 보기'} onPress={() => chooseRegion(venue)} />)}
              </View>}
              <View style={styles.row}>
                <ActionButton label="지역 선택" onPress={openPicker} />
                <ActionButton label="현재 위치" variant="secondary" onPress={() => { setManual(null); setSelected(null); void location.find(); }} />
              </View>
            </View>
          </View>}
        </View>
      </View>
      <View style={styles.tools}>
        <Pressable accessibilityRole="button" accessibilityLabel="아카이브" style={styles.link} onPress={() => router.push('/archive')}>
          <Text style={styles.caption}>아카이브  ›</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="주행 모드" style={styles.link} onPress={() => router.push('/modes')}>
          <Text style={styles.caption}>주행 모드  ›</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="축소" style={styles.icon} disabled={zoom === mapSpans.length - 1}
          onPress={() => setZoom(current => Math.min(mapSpans.length - 1, current + 1))}>
          <Text style={[styles.heading, zoom === mapSpans.length - 1 && styles.caption]}>−</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="확대" style={styles.icon} disabled={zoom === 0}
          onPress={() => setZoom(current => Math.max(0, current - 1))}>
          <Text style={[styles.heading, zoom === 0 && styles.caption]}>＋</Text>
        </Pressable>
      </View>
    </ScrollView>
    <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
      <View style={[styles.backdrop, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={styles.heading}>{sheet === 'region' ? '거리 기준 지역' : '주변 장소'}</Text>
            <CatalogOption label="닫기" onPress={() => setSheet(null)} />
          </View>
          {sheet === 'region' && <TextInput accessibilityLabel="지역과 장소 검색" placeholder="지역이나 코스 이름"
            placeholderTextColor={color.mutedText} style={styles.input} value={query} onChangeText={setQuery} />}
          <ScrollView key={query} style={styles.sheetScroll} keyboardShouldPersistTaps="handled">
            {(sheet === 'region' ? !matches.length : !sheet?.length) && <Text style={styles.hint}>표시할 장소가 없어요.</Text>}
            {sheet === 'region' ? matches.map(venue => <PlaceRow key={venue.id} venue={venue}
              onPress={() => chooseRegion(venue)} />)
              : sheet?.map(({ venue, km, bearing }) => <PlaceRow key={venue.id} venue={venue}
                distance={describeDistance(km, bearing)} onPress={() => select(venue)} />)}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
}

function PlaceRow({ venue, distance, onPress }: { venue: Mission; distance?: string; onPress: () => void }) {
  const type = `${missionKind[venue.kind]}${venue.browseOnly && !(venue.kind === 'circuit' && venue.entryLabel) ? ' · 자료만 보기' : ''}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={[venue.name, type, venue.region, distance].filter(Boolean).join(', ')}
    onPress={onPress} style={styles.place}>
    <View style={styles.placeName}>
      <Text style={styles.name}>{venue.name}</Text>
      <Text style={styles.caption}>{type} · {venue.region || venue.country}</Text>
    </View>
    {!!distance && <Text style={styles.range}>{distance}</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  body: { paddingBottom: space.lg },
  wide: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  half: { flex: 1 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: space.sm, paddingVertical: space.xs, gap: space.xs },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, backgroundColor: color.topRail, minHeight: 54 },
  brand: { width: 34, height: 22 },
  mark: { width: 23, height: 23 },
  icon: { width: minTarget, minHeight: minTarget, justifyContent: 'center', alignItems: 'center' },
  location: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.sm, minHeight: minTarget },
  basis: { color: color.paper, flexShrink: 1, fontSize: font.body, fontWeight: '800' },
  filters: { flexDirection: 'row', backgroundColor: color.topRail, alignItems: 'center', paddingHorizontal: space.sm },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: minTarget, borderBottomWidth: 2, borderColor: 'transparent' },
  chosen: { borderColor: color.shared },
  count: { justifyContent: 'center', minHeight: minTarget, paddingHorizontal: space.sm },
  link: { minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space.sm },
  empty: { backgroundColor: color.panel, borderTopWidth: 3, borderColor: color.winding },
  shade: { backgroundColor: 'rgba(8,14,21,0.66)', paddingHorizontal: space.lg, paddingVertical: space.lg, gap: space.md },
  hint: { fontSize: font.secondary, color: color.paper },
  input: { color: color.paper, fontSize: font.body, paddingHorizontal: space.md, marginVertical: space.sm, minHeight: minTarget, backgroundColor: color.panel },
  shortcuts: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  caption: { color: color.mutedText, fontSize: font.secondary, flexShrink: 1 },
  range: { color: color.shared, fontSize: font.secondary, fontWeight: '700' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: color.ink + 'B3' },
  sheet: { maxHeight: '88%', padding: space.lg, backgroundColor: color.base, borderTopWidth: 2, borderColor: color.shared },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  heading: { color: color.paper, fontSize: 22, fontWeight: '800' },
  place: { minHeight: minTarget, paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  placeName: { flex: 1 },
  name: { color: color.paper, fontSize: font.body, fontWeight: '700' },
});
