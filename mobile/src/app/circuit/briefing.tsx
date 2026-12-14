import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { foreground } from '@/adapters/location';
import { trackFor } from '@/archive/catalog';
import { CircuitPage } from '@/circuit/CircuitPage';
import { CircuitHud } from '@/circuit/Hud';
import { Practice } from '@/circuit/Practice';
import { canTime, point, type Track } from '@/circuit/run';
import { CircuitSession } from '@/circuit/session';
import { trackName } from '@/circuit/summary';
import { DriveRoute } from '@/domain/drive/route';
import { HudMap } from '@/features/drive/HudMap';
import { useDriveAction } from '@/features/drive/useDrive';
import { JournalLoadError } from '@/features/journal/JournalPage';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { useNearbyLocation } from '@/nearby/useNearbyLocation';
import { getActiveSession, type RoadSession } from '@/storage/sessions';
import { color, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Fact, s } from '@/winding/WindingPage';

function Check({ label, hint, checked, toggle, disabled }: {
  label: string; hint: string; checked: boolean; toggle: () => void; disabled: boolean;
}) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityHint={hint}
    accessibilityState={{ checked, disabled }} disabled={disabled} style={styles.check} onPress={toggle}>
    <View style={[styles.box, checked && styles.checked]}>{checked && <Text style={styles.tick}>✓</Text>}</View>
    <View style={styles.copy}>
      <Text style={s.name}>{label}</Text>
      <Text style={s.caption}>{hint}</Text>
    </View>
  </Pressable>;
}

function recover(row: RoadSession) {
  if (row.mode === 'circuit') router.push({ pathname: '/circuit/records', params: { sessionId: row.session_id } });
  else router.push('/recovery');
}

const maxAge = 8000;

function isFresh(timestamp?: number) {
  if (timestamp === undefined) return false;
  const age = Date.now() - timestamp;
  return age >= 0 && age < maxAge;
}

// The exploration watch has a longer TTL than on-site confirmation.
function useFreshFix(timestamp?: number) {
  const subscribe = useCallback((change: () => void) => {
    if (timestamp === undefined || !isFresh(timestamp)) return () => {};
    const timer = setTimeout(change, timestamp + maxAge - Date.now());
    return () => clearTimeout(timer);
  }, [timestamp]);
  return useSyncExternalStore(subscribe, () => isFresh(timestamp));
}

function Prepare({ track, enter, back }: { track: Track; enter: (value: CircuitSession) => void; back: () => void }) {
  const [authorized, setAuthorized] = useState(false);
  const [stationary, setStationary] = useState(false);
  const [opted, setOpted] = useState(false);
  const { find, fix, message, stop } = useNearbyLocation(true);
  const { snapshot, reload } = useJournalQuery(getActiveSession);
  const pending = snapshot.status === 'ready' && snapshot.data;
  const action = useDriveAction();
  usePreventRemove(action.busy);
  const label = trackName(track.venueId, track.id);
  const route = useMemo(() => new DriveRoute(track.coords.map(point), null), [track]);
  const position = fix ? { lat: fix.coords.latitude, lon: fix.coords.longitude } : null;
  const timed = canTime(track);
  const fresh = useFreshFix(fix?.timestamp);
  const gps = !fix || !position || fix.mocked || !fresh ? 'GPS 신호 대기' :
    fix.approximate || fix.coords.accuracy == null || !Number.isFinite(fix.coords.accuracy) || fix.coords.accuracy < 0
    || fix.coords.accuracy > (opted ? 8 : 15) ? '정확한 위치 필요' :
    route.project(position).nearestM > 500 ? '서킷 현장에서만 시작 가능' :
    (fix.coords.speed ?? 0) > 0.8 ? '정차 후 시작 가능' : '확인 완료';
  const allowed = gps === '확인 완료' && authorized && stationary && snapshot.status === 'ready' && !pending && !action.busy;
  const start = () => action.run(async () => {
    if (!allowed || !fix) return;
    const active = await getActiveSession();
    if (active) { recover(active); return; }
    if (!isFresh(fix.timestamp) || !foreground()) throw new Error('stale');
    const session = new CircuitSession(track, opted && timed);
    await session.start();
    stop();
    enter(session);
  }, '최근 위치와 저장 상태를 다시 확인하세요.');

  return <CircuitPage title="현장 준비" section="BEFORE THE SESSION" onBack={action.busy ? undefined : back}
    footer={pending ? <ActionButton label="미완료 기록 확인" onPress={() => recover(pending)} /> :
      <ActionButton label="현장 세션 시작" forward={false} disabled={!allowed} onPress={start} />}>
    <Text style={s.title}>현장 세션 준비</Text>
    <Text style={s.caption}>{label} · {track.direction}</Text>
    {pending && <Text style={s.name} accessibilityRole="alert">먼저 미완료 기록을 확인하세요.</Text>}
    {snapshot.status === 'error' && <JournalLoadError reload={reload} />}
    <HudMap course={{ name: label, route: [...route.points], entry: null, exit: null }}
      position={gps === '확인 완료' ? position : null} circuit={track.direction} height={142} reverse={false} />
    <Check checked={authorized} disabled={action.busy} toggle={() => setAuthorized(!authorized)}
      label="폐쇄 운영 회차의 참가 허가를 확인했어요" hint="시설 출입과 세션 참가 허가는 달라요." />
    <Check checked={stationary} disabled={action.busy} toggle={() => setStationary(!stationary)}
      label="피트의 안전한 곳에 정차했어요" hint="주행 중 화면을 조작하지 않도록 준비하세요." />
    <Fact label="현장 정밀 위치" value={gps} />
    {gps !== '확인 완료' && <>
      {!!message && <Text style={s.caption}>정밀 위치 권한과 기기 위치 설정을 확인하세요.</Text>}
      <ActionButton label="위치 다시 확인" variant="secondary" disabled={action.busy} onPress={() => void find()} />
    </>}
    {timed ? <Check checked={opted} disabled={action.busy} toggle={() => setOpted(!opted)} label="임시 계측을 사용해요"
      hint={opted ? '정방향 첫 통과부터 참고 랩을 남겨요. 개인 최고 기록에서 제외됩니다.' : '선택하지 않으면 세션 경과만 기록합니다.'} /> :
      <Text style={s.name}>랩 계측 안 함 · 세션 경과만 기록합니다.</Text>}
    <Text style={s.caption}>{timed && '시설 입구와 계측선은 다른 위치예요. '}화면을 떠나면 위치 수신이 중단됩니다.</Text>
    <Text style={s.caption}>현장 운영진의 지시와 깃발 신호를 우선하세요.</Text>
    {!!action.error && <Text accessibilityRole="alert" style={s.body}>{action.error}</Text>}
  </CircuitPage>;
}

function Briefing({ track, mode, enter }: { track: Track; mode?: string; enter: (value: CircuitSession) => void }) {
  const timed = canTime(track);
  const [stage, setStage] = useState(mode === 'ready' || (mode === 'demo' && timed) ? mode : 'brief');
  const label = trackName(track.venueId, track.id);
  const layouts = () => router.canGoBack() ? router.back() :
    router.replace({ pathname: '/circuit/[id]', params: { id: track.venueId, layout: track.id } });
  const back = () => mode ? layouts() : setStage('brief');
  if (stage === 'demo' && timed) return <Practice track={track} close={back} />;
  if (stage === 'ready') return <Prepare track={track} enter={enter} back={back} />;
  return <CircuitPage title="서킷 브리핑" section="CIRCUIT" onBack={layouts} footer={<>
    <ActionButton label="현장 세션 준비" onPress={() => setStage('ready')} />
    {timed && <ActionButton label="7장면 체험으로 살펴보기" variant="secondary" onPress={() => setStage('demo')} />}
  </>}>
    <Text style={s.title}>{label}</Text>
    <Fact label={track.direction} value={track.km.toFixed(3) + ' km'} />
    <HudMap course={{ name: label, route: track.coords.map(point), entry: null, exit: null }}
      position={null} circuit={track.direction} height={178} reverse={false} />
    <Text style={s.name}>{timed ? '인제 임시 계측선 · 선택 사항' : '세션 경과만 기록'}</Text>
    <Text style={s.body}>{timed ? '첫 정방향 통과부터 참고 랩을 기록해요. 피트나 신호 공백으로 끊긴 랩은 제외합니다.' :
      '확인된 계측선이 없어요. 미니맵과 현재 속도, 세션 경과만 표시합니다.'}</Text>
    {track.id === 'KR-INJE::full' && <ActionButton label="코드라이버 정차 연습" variant="secondary"
      onPress={() => router.push({ pathname: '/codriver', params: { kind: 'circuit' } })} />}
  </CircuitPage>;
}

export default function CircuitBriefing() {
  const { id, layout, mode } = useLocalSearchParams<{ id: string; layout: string; mode?: string }>();
  const track = trackFor(id, layout);
  const [session, setSession] = useState<CircuitSession | null>(null);
  const [result, setResult] = useState('');
  usePreventRemove(!!session && !result);
  useEffect(() => {
    if (result) router.replace({ pathname: '/circuit/records', params: { sessionId: result } });
  }, [result]);
  if (session) return <CircuitHud session={session} done={() => setResult(session.id)} />;
  if (!track) return <CircuitPage title="서킷 브리핑" section="CIRCUIT" footer={
    <ActionButton label="서킷 선택" onPress={() => router.replace({ pathname: '/archive', params: { filter: 'circuit' } })} />
  }>
    <Text style={s.title}>주행 화면을 지원하지 않는 레이아웃이에요.</Text>
    {!!id && <ActionButton label="도면 보기" variant="secondary"
      onPress={() => router.replace({ pathname: '/archive/[id]', params: { id, layout } })} />}
  </CircuitPage>;
  return <Briefing key={track.id} track={track} mode={mode} enter={setSession} />;
}

const styles = StyleSheet.create({
  check: { flexDirection: 'row', alignItems: 'center', minHeight: minTarget, gap: space.lg,
    paddingBottom: space.sm, borderBottomWidth: 1, borderColor: color.line },
  copy: { flex: 1, gap: space.xs },
  box: { width: 24, height: 24, borderWidth: 2, borderColor: color.mutedText, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: color.shared, borderColor: color.shared },
  tick: { color: color.ink, fontWeight: '800' },
});
