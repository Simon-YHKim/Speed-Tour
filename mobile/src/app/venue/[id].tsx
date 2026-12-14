import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { closeVisitAlert } from '@/adapters/notifications';
import { art } from '@/kit';
import { getAlertPlace, getCircuitAccess } from '@/data/alerts';
import { useNearbyLocation } from '@/nearby/useNearbyLocation';
import { courseLine } from '@/domain/proximity/copy';
import { bearingDegrees, compass8, haversineKm } from '@/geo/nearby';
import { useLastKnownPosition } from '@/geo/useLastKnownPosition';
import { NearbyPage, Row, s } from '@/proximity/NearbyPage';
import { hasActiveSession, readVisit } from '@/storage/proximity';
import { color, mosaic, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogOption } from '@/ui/CatalogOption';
import { SunLine } from '@/ui/SunLine';
import { formatDistance } from '@/winding/catalog';

export default function VenueAlert() {
  const { id, source } = useLocalSearchParams<{ id: string; source?: string }>();
  const course = typeof id === 'string' && (!source || source === 'nearby') ? getAlertPlace(id) : undefined;
  const [check, setCheck] = useState<{ id: string; active: boolean; visit: Awaited<ReturnType<typeof readVisit>> } | null>(null);
  const [message, setMessage] = useState('');
  const cached = useLastKnownPosition();
  const { fix, lastReceived } = useNearbyLocation(!!course?.alert);
  const position = fix ? { lat: fix.coords.latitude, lon: fix.coords.longitude } : lastReceived ? null : cached;
  useFocusEffect(useCallback(() => {
    let version = 0;
    async function refresh() {
      const run = ++version;
      if (!course?.alert) return;
      try {
        const [active, visit] = await Promise.all([hasActiveSession(), readVisit(course.id)]);
        if (run === version) setCheck({ id: course.id, active, visit });
      } catch { if (run === version) { setCheck(null); setMessage('주행 상태와 방문 시각을 확인할 수 없어요.'); } }
    }
    setMessage('');
    void refresh();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { version++; sub.remove(); };
  }, [course]));
  const back = <ActionButton label="돌아가기" variant="secondary" onPress={() => router.replace('/nearby')} />;
  if (!course?.alert) return <NearbyPage section="NEARBY" footer={back}>
    <Text style={s.note}>현재 알림 대상에서 찾을 수 없는 코스예요. 주변 목록에서 다른 코스를 확인하세요.</Text>
  </NearbyPage>;
  const verified = check?.id === id ? check : null;
  const visit = verified?.visit;
  const circuit = !!getCircuitAccess(id);
  const target = course.alert;
  const description = courseLine(course.id);
  const away = position ? haversineKm(position, target) : null;
  const bearing = position ? bearingDegrees(position, target) : null;
  const canMute = visit && visit.visit_seq > 0 && (visit.occupancy === 'inside' || visit.occupancy === 'exit_candidate');
  async function closeVisit() {
    try {
      if (visit) await closeVisitAlert(id, visit.visit_seq);
      router.replace('/nearby');
    } catch { setMessage('이번 방문 알림을 닫지 못했어요.'); }
  }
  return <NearbyPage section="NEARBY" footer={verified?.active ? <>
    <ActionButton label="진행 중인 주행 확인" onPress={() => router.replace('/recovery')} />{back}
  </> : <>
    <ActionButton label={circuit ? '서킷 살펴보기' : '와인딩 살펴보기'} disabled={!verified}
      onPress={() => router.push({ pathname: circuit ? '/circuit/[id]' : '/winding/[id]', params: { id } })} />
    <ActionButton label={circuit ? '출입구 방향' : '진입점 방향'} variant="secondary" disabled={!verified}
      onPress={() => router.push({ pathname: '/guide/[id]', params: { id } })} />
  </>}>
    <View style={styles.hero}>
      <Image source={circuit ? art.pitStraight : mosaic.road} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />
      <View style={styles.legend}>
        <Text style={s.accent}>근처 코스 알림 · {circuit ? '서킷' : '와인딩'}</Text>
        <Text accessibilityRole="header" style={s.title}>{course.name}</Text>
      </View>
    </View>
    {!!description && <Text style={s.note}>{description}</Text>}
    <Text style={s.caption}>{fix ? (fix.approximate ? '대략적 현재 위치 기준' : '현재 위치 기준') :
      away === null ? '현재 위치를 확인하지 못했어요.' : '최근 확인한 위치 기준입니다.'}</Text>
    {!fix && <Text style={s.caption}>알림을 감지한 뒤 위치가 달라졌을 수 있어요.</Text>}
    <SunLine at={target} />
    <Row label={circuit ? '출입구' : '진입점'} value={course.alert.label} />
    <Row label={circuit ? '출입구까지 직선' : '진입점까지 직선'} value={away === null ? '— · 위치 없음'
      : `${formatDistance(away)}${bearing === null ? '' : ` · ${compass8(bearing)}쪽`}`} />
    <Row label="코스" value={circuit ? course.region + ' · 시설 입구' : `${course.region} · ${course.km === null ? '길이 미확인' : formatDistance(course.km)}`} />
    <Row label="마지막 확인" value={visit ? new Date(visit.updated_at_utc_ms).toLocaleString('ko-KR') : verified ? '방문 시각 없음' : message ? '확인 불가' : '확인 중'} />
    {verified?.active && <Text style={s.note}>기록 중인 주행이 있어요. 주행 복구 화면에서 먼저 확인하세요.</Text>}
    {!!message && <Text style={s.note} accessibilityRole="alert">{message}</Text>}
    <View style={s.choices}>
      <CatalogOption label="이번 방문 알림 닫기" disabledLabel="이번 방문 알림 닫기 · 방문 중에만" disabled={!canMute} onPress={() => void closeVisit()} />
      <CatalogOption label="알림 설정" onPress={() => router.push('/settings')} />
      <CatalogOption label="돌아가기" onPress={() => router.replace('/nearby')} />
    </View>
  </NearbyPage>;
}
const styles = StyleSheet.create({
  hero: { minHeight: 190, justifyContent: 'flex-end', backgroundColor: color.panel },
  legend: { gap: space.xs, padding: space.md, backgroundColor: 'rgba(12,18,26,0.84)' },
});
