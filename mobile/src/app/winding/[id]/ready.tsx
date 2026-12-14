import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { goodPosition, normalizeLocation, stationarySpeed } from '@/domain/drive';
import { primaryVehicle, readProfile } from '@/profile/store';
import { drive } from '@/features/drive/controller';
import { getDatabase } from '@/storage/database';
import { haversineKm } from '@/geo/nearby';
import { getActiveSession } from '@/storage/sessions';
import { readTracePreference, writeTracePreference } from '@/storage/tracePreference';
import { color, font, minTarget, space } from '@/theme';
import { CourseMap } from '@/winding/CourseMap';
import { ActionButton } from '@/ui/ActionButton';
import { SunLine } from '@/ui/SunLine';
import { arrivalStatus, formatDistance, isBrowseOnly, selectDirection, type WindingCourse } from '@/winding/catalog';
import { FRESH_MS, isFreshFix, useWindingLocation } from '@/winding/useWindingLocation';
import { Fact, MissingCourse, s, useCourseParams, WindingPage } from '@/winding/WindingPage';

export default function WindingReady() {
  const { course, direction } = useCourseParams();
  const [attempt, setAttempt] = useState(0);
  if (!course) return <MissingCourse />;
  const trip = selectDirection(course, direction);
  if (isBrowseOnly(course)) return <WindingPage section="TRAILHEAD" footer={
    <ActionButton label="브리핑 보기" variant="winding"
      onPress={() => router.replace({ pathname: '/winding/[id]/briefing', params: trip.params })} />
  }>
    <Text style={s.title}>{course.name}</Text>
    <Text style={s.body}>이 코스는 자료만 볼 수 있어요</Text>
  </WindingPage>;
  return <Ready key={course.id + '/' + attempt} course={course} trip={trip} retry={() => setAttempt(n => n + 1)} />;
}

function atRest(fix: ReturnType<typeof useWindingLocation>['fix']) {
  return !!fix && isFreshFix(fix) && goodPosition(normalizeLocation(fix)) && stationarySpeed(fix.coords.speed);
}

function Ready({ course, trip, retry }: {
  course: WindingCourse; trip: ReturnType<typeof selectDirection>; retry: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const interrupted = useRef(0);
  const { fix, message, latest } = useWindingLocation(useCallback(sample => {
    if (!atRest(sample)) {
      interrupted.current++;
      setConfirmed(false);
    }
  }, []));
  const [trace, setTrace] = useState<boolean | null>(null);
  const [trial, setTrial] = useState(false);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const starting = useRef(false);
  const focus = useRef<object | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [check, setCheck] = useState<'loading' | 'active' | 'ready' | 'error'>('loading');
  const [vehicle, setVehicle] = useState('확인 중');
  const stopped = atRest(fix);

  useFocusEffect(useCallback(() => {
    const screen = {};
    focus.current = screen;
    setTrace(null);
    setConfirmed(false);
    setCheck('loading');
    getActiveSession().then(active => {
      if (focus.current === screen) setCheck(active ? 'active' : 'ready');
    }).catch(() => { if (focus.current === screen) setCheck('error'); });
    readProfile().then(profile => {
      if (focus.current === screen) setVehicle(primaryVehicle(profile)?.name || '대표 차량 없음');
    }).catch(() => { if (focus.current === screen) setVehicle('확인 불가'); });
    setNotice('');
    readTracePreference().then(value => {
      if (focus.current === screen) setTrace(value);
    }).catch(() => {
      if (focus.current === screen) setNotice('궤적 보관 설정을 읽을 수 없어요.');
    });
    return () => { focus.current = null; };
  }, []));

  async function toggleTrace() {
    if (trace == null || writing.current || starting.current || check !== 'ready') return;
    writing.current = true;
    setSaving(true);
    setNotice('');
    try {
      await writeTracePreference(!trace);
      setTrace(!trace);
    } catch {
      setNotice('변경을 저장하지 못했어요. 다시 선택해 주세요.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  const distance = fix && trip.entry && isFreshFix(fix) ? haversineKm(
    { lat: fix.coords.latitude, lon: fix.coords.longitude }, trip.entry,
  ) : null;
  async function start() {
    const screen = focus.current;
    const run = interrupted.current;
    if (starting.current || writing.current || !screen || !trip.entry || !atRest(latest.current) ||
      !isForeground() || !confirmed || check !== 'ready') return;
    starting.current = true;
    setLeaving(true);
    let dispatched = false;
    try {
      const active = await getActiveSession();
      if (focus.current !== screen || !isForeground()) return;
      if (active) {
        setCheck('active');
        return;
      }
      const lead = trial ? await getDatabase().then(db =>
        db.getFirstAsync<{ lead: string }>("SELECT lead FROM codriver_preferences WHERE kind = 'road'"))
        .catch(() => null) : null;
      const sample = latest.current;
      if (focus.current !== screen || !isForeground() || !sample || !atRest(sample) || run !== interrupted.current) return;
      const cmd = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      const params = { venueId: course.id, direction: trip.direction, cmd };
      drive.prepareStart(params, sample.timestamp + FRESH_MS);
      if (trial) drive.prepareTrial(cmd, lead?.lead === 'early' ? 9 : lead?.lead === 'late' ? 4 : 6);
      router.replace({ pathname: '/drive', params });
      dispatched = true;
    } catch {
      if (focus.current === screen) setCheck('error');
    } finally {
      if (!dispatched) {
        starting.current = false;
        setLeaving(false);
      }
    }
  }

  const reason = check === 'loading' ? '이전 일지를 확인하고 있어요.' :
    check === 'active' ? '이전 일지가 남아 있어요' :
    check === 'error' ? '이전 일지를 확인하지 못했어요. 다시 시도해 주세요.' :
    !trip.entry ? '진입점 위치를 확인할 수 없어요.' :
    distance === null ? '기록을 시작하려면 현재 위치가 필요해요.' :
    !stopped ? '안전한 곳에 차를 세우고 정확한 위치와 속도 수신을 기다려 주세요.' :
    !confirmed ? '정차 확인 후 시작할 수 있어요.' : '';
  return <WindingPage title="기록 준비" footer={<View style={styles.conflict}>
    <View style={s.row}>
      {check === 'active' ? <ActionButton label="이전 일지 확인" onPress={() => router.replace('/recovery')} /> :
        check === 'error' ? <ActionButton label="다시 확인" onPress={retry} /> :
        distance === null ? <ActionButton label="위치 권한 확인" onPress={() => router.push('/permissions')} /> :
        <ActionButton label="일지 시작" disabled={!!reason || leaving || saving} onPress={start} />}
    </View>
    {!!reason && <Text accessibilityLiveRegion="polite" style={s.caption}>{reason}</Text>}
  </View>}>
    <Text style={s.eyebrow}>BEFORE YOU GO</Text>
    <View style={styles.trial}>
      <View style={{ flexShrink: 1 }}>
        <Text accessibilityRole="header" style={s.title}>{course.name}</Text>
        <Text style={s.caption}>{trip.label}{!course.reverseAllowed && ' · 편도'}</Text>
      </View>
      {course.km != null && <Text style={styles.km}>{course.km.toFixed(1)} km</Text>}
    </View>
    <CourseMap course={course} compact />
    <View>
      <Fact label="GPS" value={distance === null ? '현재 위치 없음' : stopped ? '위치 확인됨 · 정차 속도' : '정차 확인 대기'} />
      <Fact label={`진입 ${trip.entryLetter} · ${arrivalStatus(distance)}`} value={trip.entry?.label ?? '지점 미확인'} />
      <Fact label="진입점까지 직선거리" value={distance == null ? '—' : formatDistance(distance)} />
    </View>
    {!fix && !!message && <Text style={s.caption}>{message}</Text>}
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`이번 기록의 차량, ${vehicle}`}
        style={styles.trial} onPress={() => router.push('/profile')}>
        <Text style={s.name}>이번 기록의 차량</Text>
        <Text style={s.caption}>{vehicle}　›</Text>
      </Pressable>
      <Pressable accessibilityRole="switch" accessibilityLabel="정밀 궤적 보관"
        accessibilityState={{ checked: trace ?? false, disabled: trace == null || saving || check !== 'ready' }}
        disabled={trace == null || saving || check !== 'ready'} onPress={toggleTrace} style={styles.toggle}>
        <Text style={s.name}>정밀 궤적 보관</Text>
        <Text style={s.accent}>{saving ? '저장 중' : trace == null ? (notice ? '확인 불가' : '확인 중') : trace ? '켬' : '끔'}</Text>
      </Pressable>
      <Text style={s.caption}>켜면 이번 주행의 위치 기록을 이 기기에 저장해요(서버로 보내지 않아요). 일지에서 구간별 속도를 볼 수 있고, 일지마다 지울 수 있어요.</Text>
      {!!notice && <Text accessibilityRole="alert" style={s.caption}>{notice}</Text>}
    </View>
    <Pressable accessibilityRole="checkbox" accessibilityLabel="안전한 곳에 정차했어요"
      accessibilityState={{ checked: confirmed, disabled: !stopped || leaving || check !== 'ready' }}
      disabled={!stopped || leaving || check !== 'ready'} onPress={() => setConfirmed(!confirmed)} style={styles.toggle}>
      <Text style={confirmed ? s.accent : s.name}>{confirmed ? '☑' : '☐'}　안전한 곳에 정차했어요</Text>
    </Pressable>
    <Text style={s.caption}>출발 전에 화면 조작을 마쳐 주세요. 화면을 끄거나 다른 앱을 열면 그동안은 미확인으로 남아요.</Text>
    <SunLine at={trip.entry} />
    {trip.direction === 'AB' && course.route.length >= 3 && <View style={s.panel}>
      <Pressable accessibilityRole="switch" accessibilityLabel="코드라이버 무음 검증"
        accessibilityState={{ checked: trial, disabled: leaving || check !== 'ready' }} disabled={leaving || check !== 'ready'}
        onPress={() => setTrial(!trial)} style={styles.trial}>
        <Text style={s.name}>코드라이버 무음 검증</Text>
        <Text style={s.accent}>{trial ? '켬' : '끔'}</Text>
      </Pressable>
      <Text style={s.caption}>새로 시작하는 일지 한 번만 적용해요. 소리 없이 GPS와 휴대폰 움직임을 비교해요.</Text>
      {trial && <Text style={s.body}>정차 중 화면이 차 안쪽을 향하게 폰을 세워 고정해 주세요. 결과는 주행을 마친 뒤에만 볼 수 있고 앱을 종료하거나 새 일지를 시작하면 사라져요.</Text>}
    </View>}
    <View style={s.row}>
      <ActionButton label="진입점 방향" variant="secondary" disabled={!trip.guide}
        onPress={() => { if (trip.guide) router.push(trip.guide); }} />
      {course.reverseAllowed && <ActionButton label="방향 수정" variant="secondary" onPress={() => router.navigate({ pathname: '/winding/[id]', params: trip.params })} />}
      <ActionButton label="위치 사용" variant="secondary" onPress={() => router.push('/permissions')} />
    </View>
  </WindingPage>;
}

function isForeground() {
  return AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
}

const styles = StyleSheet.create({
  trial: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    columnGap: space.md, minHeight: minTarget },
  conflict: { flex: 1, gap: space.sm },
  km: { fontFamily: font.display, fontSize: 34, color: color.paper },
  toggle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    columnGap: space.md, minHeight: minTarget, marginTop: space.sm, borderTopColor: color.line, borderTopWidth: 1 },
});
