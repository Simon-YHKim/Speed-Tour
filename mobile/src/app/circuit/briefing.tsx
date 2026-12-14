import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { foreground } from '@/adapters/location';
import { trackFor } from '@/archive/catalog';
import { Practice } from '@/circuit/Practice';
import { CircuitHud } from '@/circuit/Hud';
import { canTime, point, type Track } from '@/circuit/run';
import { CircuitSession } from '@/circuit/session';
import { trackName } from '@/circuit/summary';
import { DriveRoute } from '@/domain/drive/route';
import { HudMap } from '@/features/drive/HudMap';
import { useDriveAction } from '@/features/drive/useDrive';
import { JournalPage } from '@/features/journal/JournalPage';
import { useNearbyLocation } from '@/nearby/useNearbyLocation';
import { getActiveSession } from '@/storage/sessions';
import { color, minTarget } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Fact, s } from '@/winding/WindingPage';

function Check({ label, checked, toggle }: { label: string; checked: boolean; toggle: () => void }) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }}
    style={[s.panel, { minHeight: minTarget }]} onPress={toggle}>
    <Text style={[s.name, checked && { color: color.circuit }]}>{checked ? '☑' : '☐'}　{label}</Text>
  </Pressable>;
}

function Prepare({ track, enter }: { track: Track; enter: (value: CircuitSession) => void }) {
  const [practice, setPractice] = useState(false);
  const [ready, setReady] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [opted, setOpted] = useState(false);
  const { find, fix, message, stop } = useNearbyLocation(ready);
  const action = useDriveAction();
  usePreventRemove(action.busy);
  const label = trackName(track.venueId, track.id);
  const route = useMemo(() => new DriveRoute(track.coords.map(point), null), [track]);
  const position = fix ? { lat: fix.coords.latitude, lon: fix.coords.longitude } : null;
  const timed = canTime(track);
  const gps = !fix || !position || fix.mocked || !Number.isFinite(fix.timestamp) ? '신호 대기' :
    fix.approximate || fix.coords.accuracy == null || !Number.isFinite(fix.coords.accuracy) || fix.coords.accuracy < 0 || fix.coords.accuracy > (opted ? 8 : 15)
      ? '정확한 위치 필요' : route.project(position).nearestM > 500 ? '서킷 현장에서만 시작 가능' :
      (fix.coords.speed ?? 0) > 0.8 ? '정차 후 시작 가능' : '준비 완료';
  const allowed = gps === '준비 완료' && authorized && !action.busy;
  const start = () => action.run(async () => {
    if (!allowed || !fix) return;
    if (await getActiveSession()) { router.push('/recovery'); return; }
    const age = Date.now() - fix.timestamp;
    if (age < 0 || age > 8000 || !foreground()) throw new Error('stale');
    const session = new CircuitSession(track, opted && timed);
    await session.start();
    stop();
    enter(session);
  }, '최근 위치와 저장 상태를 다시 확인하세요.');
  if (practice && timed) return <JournalPage circuit section="PRACTICE" footer={
    <ActionButton label="모의 체험 닫기" variant="secondary" onPress={() => setPractice(false)} />
  }><Practice track={track} close={() => setPractice(false)} /></JournalPage>;
  return <JournalPage circuit section={ready ? 'TRACK CHECK' : 'BRIEFING'} footer={<>
    <ActionButton label={ready ? '브리핑' : '레이아웃 선택'} variant="secondary" forward={false} disabled={action.busy}
      onPress={() => {
        if (ready) { stop(); setReady(false); setAuthorized(false); setOpted(false); }
        else router.replace({ pathname: '/circuit/[id]', params: { id: track.venueId } });
      }} />
    {ready ? <ActionButton variant="circuit" label={opted ? '참고 계측 시작' : '계측 없이 주행 화면'}
      disabled={!allowed} onPress={start} /> :
      <ActionButton variant="circuit" label="세션 준비" onPress={() => { setReady(true); void find(); }} />}
  </>}>
    <Text style={s.title}>{label}</Text>
    <Fact label={track.direction} value={track.km.toFixed(3) + ' km'} />
    <HudMap course={{ name: label, route: track.coords.map(point), entry: null, exit: null }}
      position={gps === '준비 완료' ? position : null} circuit={track.direction} compact={ready} reverse={false} />
    {ready ? <>
      <Fact label="GPS" value={gps} />
      {gps !== '준비 완료' && <View>
        {!!message && <Text style={s.caption}>정밀 위치 권한과 기기 위치 설정을 확인하세요.</Text>}
        <ActionButton label="위치 다시 확인" variant="secondary" onPress={() => void find()} />
      </View>}
      <Check checked={authorized} toggle={() => setAuthorized(!authorized)} label="정차 중이며, 폐쇄 운영 중인 이번 회차에 참가 허가를 받았습니다." />
      {timed && <Check checked={opted} toggle={() => setOpted(!opted)} label="임시 계측선으로 GPS 참고 랩을 저장합니다. 개인 최고 기록에서는 제외합니다." />}
      <Text style={s.caption}>세션 경과와 선택한 랩만 기기에 저장해요. 화면을 떠나면 위치 수신이 중단됩니다.</Text>
      {!!action.error && <Text accessibilityRole="alert" style={s.body}>{action.error}</Text>}
    </> : <>
      <Text style={s.name}>{timed ? '인제 임시 계측선 · 선택 사항' : '세션 경과만 기록'}</Text>
      <Text style={s.body}>{timed ? '출발선을 처음 정방향으로 통과하면 첫 랩이 시작돼요. 피트 진입과 신호 공백이 있는 랩은 따로 표시합니다.' :
        '확인된 계측선이 없어요. 미니맵과 현재 속도, 세션 경과만 표시합니다.'}</Text>
      <Text style={s.caption}>현장 운영진의 지시와 깃발 신호를 우선하세요. 정차한 뒤 조작하세요.</Text>
      {timed && <ActionButton label="인제 모의 체험" variant="circuit" onPress={() => setPractice(true)} />}
      {track.id === 'KR-INJE::full' && <ActionButton label="코드라이버 연습" variant="secondary"
        onPress={() => router.push({ pathname: '/codriver', params: { kind: 'circuit' } })} />}
    </>}
  </JournalPage>;
}

export default function CircuitBriefing() {
  const { id, layout } = useLocalSearchParams<{ id: string; layout: string }>();
  const track = trackFor(id, layout);
  const [session, setSession] = useState<CircuitSession | null>(null);
  const [result, setResult] = useState('');
  usePreventRemove(!!session && !result);
  useEffect(() => {
    if (result) router.replace({ pathname: '/circuit/records', params: { sessionId: result } });
  }, [result]);
  if (session) return <CircuitHud session={session} done={() => setResult(session.id)} />;
  if (!track) return <JournalPage circuit section="CIRCUIT" footer={
    <ActionButton label="서킷 선택" onPress={() => router.replace({ pathname: '/archive', params: { filter: 'circuit' } })} />
  }><Text style={s.title}>주행 화면을 지원하지 않는 레이아웃이에요.</Text></JournalPage>;
  return <Prepare key={track.id} track={track} enter={setSession} />;
}
