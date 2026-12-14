import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { passArt } from '@/art';
import { passLight } from '@/domain/sun/copy';
import { drive } from '@/features/drive/controller';
import { getDatabase } from '@/storage/database';
import { haversineKm } from '@/geo/nearby';
import { getActiveSession } from '@/storage/sessions';
import { readTracePreference, writeTracePreference } from '@/storage/tracePreference';
import { color, minTarget, space } from '@/theme';
import { useSun } from '@/sun/useSun';
import { ActionButton } from '@/ui/ActionButton';
import { SunLine } from '@/ui/SunLine';
import { arrivalStatus, formatDistance, isBrowseOnly, selectDirection, type WindingCourse } from '@/winding/catalog';
import { isFreshFix, useWindingLocation } from '@/winding/useWindingLocation';
import { Fact, MissingCourse, s, useCourseParams, WindingPage } from '@/winding/WindingPage';

export default function WindingReady() {
  const { course, direction } = useCourseParams();
  if (!course) return <MissingCourse />;
  const trip = selectDirection(course, direction);
  if (isBrowseOnly(course)) return <WindingPage section="TRAILHEAD" footer={
    <ActionButton label="브리핑 보기" variant="winding"
      onPress={() => router.replace({ pathname: '/winding/[id]/briefing', params: trip.params })} />
  }>
    <Text style={s.title}>{course.name}</Text>
    <Text style={s.body}>이 코스는 자료만 볼 수 있어요</Text>
  </WindingPage>;
  return <Ready key={course.id} course={course} trip={trip} />;
}

function Ready({ course, trip }: { course: WindingCourse; trip: ReturnType<typeof selectDirection> }) {
  const { fix, message } = useWindingLocation();
  const [trace, setTrace] = useState<boolean | null>(null);
  const [trial, setTrial] = useState(false);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const starting = useRef(false);
  const focus = useRef<object | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [otherJournal, setOtherJournal] = useState(false);
  const sun = useSun(trip.entry);

  useFocusEffect(useCallback(() => {
    const screen = {};
    focus.current = screen;
    setTrace(null);
    setNotice('');
    readTracePreference().then(value => {
      if (focus.current === screen) setTrace(value);
    }).catch(() => {
      if (focus.current === screen) setNotice('궤적 보관 설정을 읽을 수 없어요.');
    });
    return () => { focus.current = null; };
  }, []));

  async function toggleTrace() {
    if (trace == null || writing.current || starting.current) return;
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
    if (starting.current || writing.current || !screen || !trip.entry || !isFreshFix(fix) || !isForeground()) return;
    starting.current = true;
    setLeaving(true);
    let dispatched = false;
    try {
      const active = await getActiveSession();
      if (focus.current !== screen || !isForeground()) return;
      if (active && active.venue_id !== course.id) {
        setOtherJournal(true);
        return;
      }
      const lead = trial && !active ? await getDatabase().then(db =>
        db.getFirstAsync<{ lead: string }>("SELECT lead FROM codriver_preferences WHERE kind = 'road'"))
        .catch(() => null) : null;
      if (focus.current !== screen || !isForeground() || !isFreshFix(fix)) return;
      const cmd = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      if (trial && !active) drive.prepareTrial(cmd, lead?.lead === 'early' ? 9 : lead?.lead === 'late' ? 4 : 6);
      router.replace({ pathname: '/drive', params: { venueId: course.id, direction: trip.direction, cmd } });
      dispatched = true;
    } catch {
      if (focus.current === screen) setNotice('이전 일지를 확인하지 못했어요. 다시 시도해 주세요.');
    } finally {
      if (!dispatched) {
        starting.current = false;
        setLeaving(false);
      }
    }
  }

  return <WindingPage section="TRAILHEAD" footer={otherJournal ? <View style={styles.conflict}>
    <Text accessibilityRole="alert" style={s.body}>다른 코스에서 시작한 일지가 아직 열려 있어요.</Text>
    <View style={s.row}>
      <ActionButton label="이전 일지 이어서 보기" variant="winding" onPress={() => router.replace('/recovery')} />
      <ActionButton label="돌아가기" variant="secondary" forward={false} onPress={() => setOtherJournal(false)} />
    </View>
  </View> : <>
    <ActionButton label="일지 시작" variant="winding" disabled={distance == null || leaving || saving} onPress={start} />
    <ActionButton label="진입점 다시 보기" variant="secondary" disabled={!trip.guide}
      onPress={() => { if (trip.guide) router.push(trip.guide); }} />
  </>}>
    <View style={styles.hero}>
      <Image accessible={false} contentFit="cover" source={passArt[passLight(sun?.state.phase ?? null)]} style={StyleSheet.absoluteFill} />
      <View style={styles.heroText}>
        <Text style={s.accent}>DRIVE READY</Text>
        <Text accessibilityRole="header" style={s.title}>{arrivalStatus(distance)}</Text>
        <Text style={s.name}>{course.name}</Text>
      </View>
    </View>
    <View>
      <Fact label="선택 방향" value={trip.label} />
      <Fact label={`진입 ${trip.entryLetter}`} value={trip.entry?.label ?? '지점 미확인'} />
      <Fact label="진입점까지 직선거리" value={distance == null ? '—' : formatDistance(distance)} />
      <Fact label="GPS" value={isFreshFix(fix) ? '위치 수신' : '신호 대기'} />
    </View>
    <SunLine at={trip.entry} />
    {!fix && !!message && <Text style={s.caption}>{message}</Text>}
    <View style={s.panel}>
      <Text style={s.name}>드라이브 일지</Text>
      <Text style={s.body}>경과·이동·정차 시간을 기록해요. 정차한 뒤 일지 시작을 눌러 주세요.</Text>
      <Text style={s.caption}>화면을 끄거나 다른 앱을 열면 그동안은 ‘미확인’으로 남아요.</Text>
      <Text style={s.caption}>공도에서는 교통 법규와 제한속도를 지켜 주세요.</Text>
      <Pressable accessibilityRole="switch" accessibilityLabel="정밀 궤적 보관"
        accessibilityState={{ checked: trace ?? false, disabled: trace == null || saving }}
        disabled={trace == null || saving} onPress={toggleTrace} style={styles.toggle}>
        <Text style={s.name}>정밀 궤적 보관</Text>
        <Text style={s.accent}>{saving ? '저장 중' : trace == null ? (notice ? '확인 불가' : '확인 중') : trace ? '켬' : '끔'}</Text>
      </Pressable>
      <Text style={s.caption}>켜면 이번 주행의 위치 기록을 이 기기에 저장해요(서버로 보내지 않아요). 일지에서 구간별 속도를 볼 수 있고, 일지마다 지울 수 있어요.</Text>
      {!!notice && <Text accessibilityRole="alert" style={s.caption}>{notice}</Text>}
    </View>
    {trip.direction === 'AB' && course.route.length >= 3 && <View style={s.panel}>
      <Pressable accessibilityRole="switch" accessibilityLabel="코드라이버 무음 검증"
        accessibilityState={{ checked: trial, disabled: leaving }} disabled={leaving}
        onPress={() => setTrial(!trial)} style={styles.trial}>
        <Text style={s.name}>코드라이버 무음 검증</Text>
        <Text style={s.accent}>{trial ? '켬' : '끔'}</Text>
      </Pressable>
      <Text style={s.caption}>새로 시작하는 일지 한 번만 적용해요. 소리 없이 GPS와 휴대폰 움직임을 비교해요.</Text>
      {trial && <Text style={s.body}>정차 중 화면이 차 안쪽을 향하게 폰을 세워 고정해 주세요. 결과는 주행을 마친 뒤에만 볼 수 있고 앱을 종료하거나 새 일지를 시작하면 사라져요.</Text>}
    </View>}
    <View style={s.row}>
      <ActionButton label="방향 수정" variant="secondary" onPress={() => router.navigate({ pathname: '/winding/[id]', params: trip.params })} />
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
  hero: { minHeight: 160, justifyContent: 'flex-end', borderWidth: 1, borderColor: color.line, backgroundColor: color.panel },
  heroText: { padding: space.md, gap: space.xs, backgroundColor: color.ink + 'B8' },
  toggle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    columnGap: space.md, minHeight: minTarget, marginTop: space.sm, borderTopColor: color.line, borderTopWidth: 1 },
});
