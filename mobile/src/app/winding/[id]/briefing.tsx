import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { RoadConditions } from '@/features/road/RoadConditions';
import { TrafficBlock } from '@/features/road/TrafficBlock';
import { ActionButton } from '@/ui/ActionButton';
import { SunLine } from '@/ui/SunLine';
import { endpointStatus, isBrowseOnly, selectDirection } from '@/winding/catalog';
import { CourseMap } from '@/winding/CourseMap';
import { Fact, MissingCourse, s, useCourseParams, WindingPage } from '@/winding/WindingPage';

export default function WindingBriefing() {
  const { course, direction } = useCourseParams();
  if (!course) return <MissingCourse />;
  const trip = selectDirection(course, direction);
  const browse = isBrowseOnly(course);
  const sourceDirection = course.directionKnown ? course.direction : '방향 미확인';
  return <WindingPage section="ROUTE BRIEF" footer={<>
    {!browse && <ActionButton label="드라이브 준비" variant="winding"
      onPress={() => router.push({ pathname: '/winding/[id]/ready', params: trip.params })} />}
    <ActionButton label="진입점 길안내" variant="secondary" disabled={!trip.guide}
      onPress={() => { if (trip.guide) router.push(trip.guide); }} />
  </>}>
    <Text style={s.caption}>{course.region} · 와인딩 브리핑</Text>
    <Text accessibilityRole="header" style={s.title}>{course.name}</Text>
    <CourseMap course={course} />
    {browse && <Text style={s.accent}>이 코스는 자료만 볼 수 있어요</Text>}
    <View>
      <Fact label="선택 방향" value={trip.label}
        accessibilityLabel={trip.direction === 'AB' ? 'A 진입에서 B 진출 방향' : 'B 진입에서 A 진출 방향'} />
      <Text style={s.caption}>A = 진입점 · B = 진출점</Text>
      <Fact label={`진입 ${trip.entryLetter}`} value={trip.entry?.label ?? '지점 미확인'} />
      <Fact label={`진출 ${trip.exitLetter}`} value={trip.exit?.label ?? '지점 미확인'} />
      <Fact label="진출입 자료" value={endpointStatus(course)} />
      {course.km != null && <Fact label="코스 길이" value={`${course.km} km`} />}
      <Fact label="자료 기준 방향 (A → B)" value={sourceDirection}
        accessibilityLabel={`자료 기준, A 진입에서 B 진출 방향, ${sourceDirection}`} />
    </View>
    <Text style={s.body}>{course.summary}</Text>
    {!browse && <Text style={s.caption}>드라이브 일지에 경과·이동·정차 시간을 기록해요.</Text>}
    <SunLine at={trip.entry} />
    <RoadConditions courseId={course.id} point={trip.entry ?? course.route[0]}>
      <TrafficBlock key={course.id} courseId={course.id} route={course.route} />
    </RoadConditions>
    <Text style={s.caption}>공도에서는 교통 법규와 제한속도를 지켜 주세요.</Text>
    <View style={s.panel}>
      <Text style={s.accent}>자료 출처</Text>
      <Text style={s.name}>{course.credit}</Text>
      <Text style={s.caption}>라이선스 · {course.license}</Text>
      <Text style={s.caption}>원본 · {course.src}</Text>
    </View>
    <View style={s.row}>
      <ActionButton label="방향 변경" variant="secondary" onPress={() => router.navigate({ pathname: '/winding/[id]', params: trip.params })} />
      <ActionButton label="저장 목록" variant="secondary" onPress={() => router.navigate('/saved')} />
    </View>
  </WindingPage>;
}
