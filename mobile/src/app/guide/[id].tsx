import { useKeepAwake } from 'expo-keep-awake';
import * as Location from 'expo-location';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getCircuitAccess } from '@/data/alerts';
import { bearingDegrees, compass8, haversineKm } from '@/geo/nearby';
import { NearbyPage, Row, s } from '@/proximity/NearbyPage';
import { color, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogOption } from '@/ui/CatalogOption';
import { formatDistance, isBrowseOnly, selectDirection } from '@/winding/catalog';
import { useCourseParams } from '@/winding/WindingPage';
import { isFreshFix, useWindingLocation } from '@/winding/useWindingLocation';

function Awake() { useKeepAwake(); return null; }

function useHeading(enabled: boolean) {
  const [degrees, setDegrees] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    let sub: Location.LocationSubscription | undefined;
    setDegrees(null);
    if (enabled) void Location.watchHeadingAsync(h => {
      if (!active) return;
      const value = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
      setDegrees(h.accuracy > 0 && value >= 0 && value < 360 ? value : null);
    }, () => { if (active) setDegrees(null); }).then(result => {
      if (active) sub = result;
      else result.remove();
    }).catch(() => { if (active) setDegrees(null); });
    return () => { active = false; sub?.remove(); };
  }, [enabled]));
  return degrees;
}

export default function EntryGuide() {
  const focus = useIsFocused();
  const { id } = useLocalSearchParams<{ id: string }>();
  const circuit = getCircuitAccess(id);
  const { course, direction } = useCourseParams();
  const { fix, message } = useWindingLocation();
  const trip = course ? selectDirection(course, direction) : null;
  const target = circuit?.alert ?? trip?.entry;
  const point = fix && isFreshFix(fix) ? { lat: fix.coords.latitude, lon: fix.coords.longitude } : null;
  const heading = useHeading(!!point && !!target);
  const distance = point && target ? haversineKm(point, target) : null;
  const bearing = point && target ? bearingDegrees(point, target) : null;
  const arrived = distance !== null && distance <= 0.150;
  const pointName = circuit ? '출입구' : '진입점';
  const status = !target ? `확인된 ${pointName}이 없어요.` : !point ? message || '신호 대기' :
    arrived ? `도착 후보 · ${pointName} 확인이 필요해요.` : `${pointName}까지의 직선 방향입니다.`;
  return <NearbyPage section="APPROACH" footer={<>
    {circuit && <ActionButton label="서킷 살펴보기" onPress={() => router.push({ pathname: '/circuit/[id]', params: { id } })} />}
    {arrived && course && !isBrowseOnly(course) && trip && <ActionButton label="기록 준비"
      onPress={() => { if (isFreshFix(fix)) router.push({ pathname: '/winding/[id]/ready', params: trip.params }); }} />}
    <ActionButton label="지도 다시 보기" variant="secondary" onPress={() => router.navigate('/explore')} />
  </>}>
    {focus && <Awake />}
    <Text style={s.caption}>{circuit?.name ?? course?.name ?? '코스 미확인'}</Text>
    <Text accessibilityRole="header" style={s.title}>{pointName} 방향</Text>
    <View style={styles.instrument}>
      <Text style={s.caption}>{heading === null ? '북쪽 기준' : '기기 방향 기준'}</Text>
      <Text accessible accessibilityLabel={bearing === null ? '방향 미확인' : `${pointName} 방향은 ${compass8(bearing)}쪽`} maxFontSizeMultiplier={1}
        style={[styles.arrow, { transform: [{ rotate: `${(360 + (bearing ?? 0) - (heading ?? 0)) % 360}deg` }] }]}>
        {bearing === null ? '—' : '↑'}
      </Text>
      <Text style={s.name}>{distance === null ? '—' : formatDistance(distance)} · 직선거리</Text>
    </View>
    <Row label={pointName} value={target?.label ?? '지점 미확인'} />
    <Row label="좌표 출처" value={circuit?.credit ?? course?.credit ?? '자료 없음'} />
    <Text accessibilityLiveRegion="polite" style={s.note}>{status}</Text>
    <CatalogOption label="위치 사용" onPress={() => router.push('/permissions')} />
  </NearbyPage>;
}
const styles = StyleSheet.create({
  instrument: { alignItems: 'center', backgroundColor: color.panel, padding: space.lg, borderLeftWidth: 3, borderColor: color.shared },
  arrow: { textAlign: 'center', textAlignVertical: 'center', color: color.shared, fontSize: 74, height: 102, width: 102 },
});
