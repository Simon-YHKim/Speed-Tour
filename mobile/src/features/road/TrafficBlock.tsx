import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fetchLinkSpeeds, TrafficError } from '@/adapters/traffic';
import { getCourseRoad } from '@/data/road';
import { courseTraffic, trafficLabel, type CourseTraffic } from '@/domain/road/traffic';
import type { Coordinate } from '@/geo/nearby';
import { color, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';
import { s } from '@/winding/WindingPage';

type State = { status: 'idle' | 'loading' } | { status: 'ready'; traffic: CourseTraffic | null } |
  { status: 'error'; error: unknown };

/**
 * Live traffic on the course's own node-link links. Only on tap: the user's ITS key allows about
 * 1,000 calls a month, and the kit sends data out only in a feature the user chooses.
 */
export function TrafficBlock({ courseId, route }: { courseId: string; route: readonly Coordinate[] }) {
  const road = getCourseRoad(courseId);
  const [state, setState] = useState<State>({ status: 'idle' });
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  if (!road || route.length < 2) return null;
  const load = async () => {
    setState({ status: 'loading' });
    let next: State;
    try {
      next = { status: 'ready', traffic: courseTraffic(road, await fetchLinkSpeeds(route)) };
    } catch (error) {
      next = { status: 'error', error };
    }
    if (alive.current) setState(next);
  };
  return <View accessibilityLiveRegion="polite" style={styles.block}>
    <Text style={s.accent}>교통</Text>
    {state.status === 'idle' && <>
      <CatalogOption label="교통 확인" onPress={() => void load()} />
      <Text style={s.caption}>코스 범위만 보내요. 내 위치는 보내지 않아요. 국가교통정보센터 인증키가 필요해요.</Text>
    </>}
    {state.status === 'loading' && <Text style={s.caption}>교통 정보를 받는 중…</Text>}
    {state.status === 'ready' && (state.traffic
      ? <TrafficLine traffic={state.traffic} />
      : <Text style={s.body}>이 코스 구간의 실시간 교통 정보가 없어요.</Text>)}
    {state.status === 'error' && <TrafficFailure error={state.error} retry={() => void load()} />}
  </View>;
}

function TrafficLine({ traffic }: { traffic: CourseTraffic }) {
  const speed = `평균 ${Math.round(traffic.avgKmh)} km/h`;
  const at = traffic.createdAt && /^\d{12}/.test(traffic.createdAt)
    ? ` · ${traffic.createdAt.slice(8, 10)}:${traffic.createdAt.slice(10, 12)} 기준` : '';
  return <>
    <Text style={[s.name, traffic.level && traffic.level !== 'smooth' && { color: color.winding }]}>
      {traffic.level ? `${trafficLabel[traffic.level]} · ${speed}` : speed}
    </Text>
    <Text style={s.caption}>{`코스 링크 ${traffic.courseLinks}개 중 ${traffic.readLinks}개 정보${at}`}</Text>
    <Text style={s.caption}>자료: 국가교통정보센터 실시간 교통소통정보</Text>
  </>;
}

function TrafficFailure({ error, retry }: { error: unknown; retry: () => void }) {
  const kind = error instanceof TrafficError ? error.kind : 'offline';
  if (kind === 'no_key') return <>
    <Text style={s.body}>설정에서 국가교통정보센터 인증키를 넣으면 볼 수 있어요.</Text>
    <CatalogOption label="설정 열기" onPress={() => router.push('/settings')} />
  </>;
  const message = {
    offline: '교통 정보를 받지 못했어요. 네트워크를 확인해 주세요.',
    timeout: '교통 정보 응답이 늦어요. 잠시 뒤 다시 확인해 주세요.',
    quota: '이번 달 교통 정보 조회 한도를 다 썼어요.',
    rejected: `교통 정보 서비스가 요청을 받지 않았어요${error instanceof TrafficError && error.code ? ` (${error.code})` : ''}. 인증키를 확인해 주세요.`,
    bad_response: '받은 교통 정보를 읽을 수 없어요.',
  }[kind];
  return <>
    <Text accessibilityRole="alert" style={s.body}>{message}</Text>
    {kind !== 'quota' && <CatalogOption label="교통 다시 확인" onPress={retry} />}
  </>;
}

const styles = StyleSheet.create({ block: { gap: space.xs, paddingTop: space.sm } });
