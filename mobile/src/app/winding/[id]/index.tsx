import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { selectDirection, type WindingCourse } from '@/winding/catalog';
import { Choice, MissingCourse, s, useCourseParams, WindingPage } from '@/winding/WindingPage';

function Endpoint({ title, point }: { title: string; point: WindingCourse['entry'] }) {
  return <View style={s.panel}>
    <Text style={s.accent}>{title}</Text>
    <Text style={s.name}>{point?.label ?? '지점 미확인'}</Text>
    {point && <Text style={s.caption}>좌표 확인 · {point.lat.toFixed(5)}, {point.lon.toFixed(5)}</Text>}
  </View>;
}

export default function WindingDirection() {
  const { course, direction } = useCourseParams();
  if (!course) return <MissingCourse />;
  const trip = selectDirection(course, direction);
  return <WindingPage section="ROUTE SELECT" footer={<>
    <ActionButton label="이 방향으로 브리핑" variant="winding"
      onPress={() => router.push({ pathname: '/winding/[id]/briefing', params: trip.params })} />
    <ActionButton label="진입점 길안내" variant="secondary" disabled={!trip.guide}
      onPress={() => { if (trip.guide) router.push(trip.guide); }} />
  </>}>
    <Text style={s.caption}>{course.name}{course.km != null && ` · ${course.km} km`}</Text>
    <Text accessibilityRole="header" style={s.title}>진입 방향 선택</Text>
    <View style={s.row} accessibilityRole="radiogroup" accessibilityLabel="진입 방향">
      <Choice label="A → B" accessibilityLabel="A 진입에서 B 진출 방향"
        selected={trip.direction === 'AB'} onPress={() => router.setParams({ direction: 'AB' })} />
      {course.reverseAllowed && <Choice label="B → A" accessibilityLabel="B 진입에서 A 진출 방향" selected={trip.direction === 'BA'}
        onPress={() => router.setParams({ direction: 'BA' })} />}
    </View>
    <Text style={s.caption}>A = 진입점 · B = 진출점</Text>
    {!course.reverseAllowed && <Text style={s.caption}>한 방향만 확인</Text>}
    <View style={{ gap: space.xs }}>
      <Endpoint title={`진입 ${trip.entryLetter}`} point={trip.entry} />
      <Text accessible={false} style={[s.accent, { marginLeft: space.lg }]}>│{ '\n' }↓</Text>
      <Endpoint title={`진출 ${trip.exitLetter}`} point={trip.exit} />
    </View>
    <Text style={s.caption}>현장 통제·통행 여부는 운영 정보를 확인하세요.</Text>
    <View style={s.row}><ActionButton label="와인딩 목록" variant="secondary" forward={false}
      onPress={() => router.dismissTo('/winding')} /></View>
  </WindingPage>;
}
