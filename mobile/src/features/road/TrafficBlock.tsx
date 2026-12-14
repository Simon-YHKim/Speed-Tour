import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fetchLinkSpeeds, TrafficError } from '@/adapters/traffic';
import { getCourseRoad } from '@/data/road';
import { courseTraffic, trafficLabel, type CourseTraffic } from '@/domain/road/traffic';
import { color, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';
import { s } from '@/winding/WindingPage';

type State = { status: 'idle' | 'loading' } | { status: 'ready'; traffic: CourseTraffic | null } |
  { status: 'error'; error: unknown };

/**
 * Live traffic on the course's own node-link links. Only on tap: a development ITS key allows 100 calls
 * a month, and the kit sends data out only in a feature the user chooses.
 */
export function TrafficBlock({ courseId }: { courseId: string }) {
  const road = getCourseRoad(courseId);
  const [state, setState] = useState<State>({ status: 'idle' });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  if (!road) return null;
  const load = async () => {
    setState({ status: 'loading' });
    let next: State;
    try {
      next = { status: 'ready', traffic: courseTraffic(road, await fetchLinkSpeeds(courseId)) };
    } catch (error) {
      next = { status: 'error', error };
    }
    if (alive.current) setState(next);
  };
  return <View accessibilityLiveRegion="polite" style={styles.block}>
    {state.status === 'idle' ? <CatalogOption label="교통 확인" onPress={() => void load()} />
      : <Text style={s.accent}>실시간 교통 · 선택한 코스만 조회</Text>}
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
    <Text style={s.caption}>{`코스 구간 ${Math.round(traffic.covered * 100)}%에 실시간 정보${at}`}</Text>
    <Text style={s.caption}>자료: 국가교통정보센터 실시간 교통소통정보</Text>
  </>;
}

function TrafficFailure({ error, retry }: { error: unknown; retry: () => void }) {
  const kind = error instanceof TrafficError ? error.kind : 'offline';
  if (kind === 'not_registered') return <>
    <Text style={s.body}>설정 → 회원에서 초대 코드로 가입하면 교통을 볼 수 있어요.</Text>
    <Text style={s.caption}>가입 없이도 탐색과 일지 기록을 계속할 수 있어요.</Text>
    <CatalogOption label="설정 열기" onPress={() => router.push('/settings')} />
    <CatalogOption label="교통 다시 확인" onPress={retry} />
  </>;
  const message = {
    offline: '교통 정보를 받지 못했어요. 네트워크를 확인해 주세요.',
    timeout: '교통 정보 응답이 늦어요. 잠시 뒤 다시 확인해 주세요.',
    quota: '이번 달 전체 교통 정보 조회 한도를 다 썼어요.',
    member_quota: '이번 달 내 실시간 조회 한도를 다 썼어요. 5분 안에 다른 회원이 본 코스는 볼 수 있어요.',
    suspended: '관리자가 이 계정의 실시간 교통 이용을 멈췄어요.',
    not_configured: '이 빌드에는 교통 중계 서버가 설정되지 않았어요.',
    upstream: '교통 정보 서비스에 연결할 수 없어요.',
    bad_response: '받은 교통 정보를 읽을 수 없어요.',
  }[kind];
  return <>
    <Text accessibilityRole="alert" style={s.body}>{message}</Text>
    {!['quota', 'not_configured', 'suspended'].includes(kind) && <CatalogOption label="교통 다시 확인" onPress={retry} />}
  </>;
}

const styles = StyleSheet.create({ block: { gap: space.xs } });
