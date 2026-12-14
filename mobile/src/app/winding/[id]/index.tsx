import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { refreshRegistration } from '@/adapters/geofence';
import { expireBanner } from '@/adapters/notifications';
import { isVenueMuted, setVenueMuted } from '@/storage/proximity';
import { space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogOption } from '@/ui/CatalogOption';
import { selectDirection, type WindingCourse } from '@/winding/catalog';
import { CourseMap } from '@/winding/CourseMap';
import { Choice, MissingCourse, s, useCourseParams, WindingPage } from '@/winding/WindingPage';

function Endpoint({ title, point }: { title: string; point: WindingCourse['entry'] }) {
  return <View style={s.panel}>
    <Text style={s.accent}>{title}</Text>
    <Text style={s.name}>{point?.label ?? '지점 미확인'}</Text>
    {point && <Text style={s.caption}>좌표 확인 · {point.lat.toFixed(5)}, {point.lon.toFixed(5)}</Text>}
  </View>;
}

function CourseAlerts({ id }: { id: string }) {
  const [muted, setMuted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const writing = useRef(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    setMessage('');
    isVenueMuted(id).then(value => { if (active) setMuted(value); }).catch(() => {
      if (active) setMessage('알림 설정을 읽을 수 없어요.');
    });
    return () => { active = false; };
  }, [id]));

  async function toggle() {
    if (muted === null || writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage('');
    try {
      await setVenueMuted(id, !muted);
      if (!muted) expireBanner(id);
      setMuted(!muted);
      await refreshRegistration().catch(() => setMessage('알림 목록은 앱을 다시 열면 갱신해요.'));
    } catch {
      setMessage('알림 설정을 저장하지 못했어요.');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const value = muted === null ? (message ? '확인 불가' : '확인 중') : muted ? '받지 않기' : '받기';
  return <View>
    <View style={s.fact}>
      <Text style={s.name}>이 코스 근처 알림</Text>
      <CatalogOption label={value} accessibilityLabel={`이 코스 근처 알림, ${value}`}
        selected={muted === false} disabled={muted === null || busy} disabledLabel={value} onPress={toggle} />
    </View>
    {!!message && <Text accessibilityRole="alert" style={s.caption}>{message}</Text>}
  </View>;
}

export default function WindingDirection() {
  const { course, direction } = useCourseParams();
  if (!course) return <MissingCourse />;
  const trip = selectDirection(course, direction);
  return <WindingPage title="코스 설정" footer={<>
    <ActionButton label="이 방향으로 브리핑" variant="winding"
      onPress={() => router.push({ pathname: '/winding/[id]/briefing', params: trip.params })} />
    <ActionButton label="진입점 방향" variant="secondary" disabled={!trip.guide}
      onPress={() => { if (trip.guide) router.push(trip.guide); }} />
  </>}>
    <Text style={s.eyebrow}>WINDING / {course.id}</Text>
    <Text accessibilityRole="header" style={s.title}>{course.name}</Text>
    <Text style={s.caption}>{course.region}{course.km != null && ` · ${course.km} km`}</Text>
    <CourseMap course={course} />
    <View style={s.row} accessibilityRole="radiogroup" accessibilityLabel="진입 방향">
      <Choice label="A → B" accessibilityLabel="A 진입에서 B 진출 방향"
        selected={trip.direction === 'AB'} onPress={() => router.setParams({ direction: 'AB' })} />
      {course.reverseAllowed && <Choice label="B → A" accessibilityLabel="B 진입에서 A 진출 방향" selected={trip.direction === 'BA'}
        onPress={() => router.setParams({ direction: 'BA' })} />}
    </View>
    {!course.reverseAllowed && <Text style={s.caption}>A 진입 → B 진출 방향만 확인됐어요.</Text>}
    <View style={{ gap: space.xs }}>
      <Endpoint title={`진입 ${trip.entryLetter}`} point={trip.entry} />
      <Text accessible={false} style={[s.accent, { marginLeft: space.lg }]}>│{ '\n' }↓</Text>
      <Endpoint title={`진출 ${trip.exitLetter}`} point={trip.exit} />
    </View>
    <Text style={s.caption}>현장 통제·통행 여부는 운영 정보를 확인하세요.</Text>
    {course.alert && <CourseAlerts key={course.id} id={course.id} />}
    <View style={s.row}><ActionButton label="와인딩 목록" variant="secondary" forward={false}
      onPress={() => router.dismissTo('/winding')} /></View>
  </WindingPage>;
}
