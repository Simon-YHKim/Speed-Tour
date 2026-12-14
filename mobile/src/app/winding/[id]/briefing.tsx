import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getAlertPlace } from '@/data/alerts';
import { courseLine } from '@/domain/proximity/copy';
import { RoadConditions } from '@/features/road/RoadConditions';
import { TrafficBlock } from '@/features/road/TrafficBlock';
import { useSaved } from '@/storage/useSaved';
import { color, minTarget, mosaic, space } from '@/theme';
import { useScreenFrame } from '@/ui/barRoutes';
import { ActionButton } from '@/ui/ActionButton';
import { SaveToggle } from '@/ui/SaveToggle';
import { SunLine } from '@/ui/SunLine';
import { endpointStatus, isBrowseOnly, selectDirection, type WindingCourse } from '@/winding/catalog';
import { CourseMap } from '@/winding/CourseMap';
import { Fact, MissingCourse, s, useCourseParams, WindingPage } from '@/winding/WindingPage';

export default function WindingBriefing() {
  const { course, direction } = useCourseParams();
  if (!course) return <MissingCourse />;
  return <Brief key={course.id} course={course} trip={selectDirection(course, direction)} />;
}

function Brief({ course, trip }: { course: WindingCourse; trip: ReturnType<typeof selectDirection> }) {
  const saved = useSaved();
  const [story, setStory] = useState(false);
  const browse = isBrowseOnly(course);
  const destination = saved.tripId === course.id;
  const storyLine = courseLine(course.id);
  const { device: insets } = useScreenFrame(useSafeAreaInsets());
  const openSettings = () => router.navigate({ pathname: '/winding/[id]', params: trip.params });
  return <WindingPage title="코스 브리핑" footer={<>
    {browse ? <ActionButton label="코스 설정" onPress={openSettings} /> :
      <ActionButton label="기록 준비" variant="winding"
        onPress={() => router.push({ pathname: '/winding/[id]/ready', params: trip.params })} />}
    <SaveToggle courseName={course.name} saved={saved.savedIds.has(course.id)} disabled={!saved.canEdit}
      onChange={on => void saved.save(course.id, on)} />
  </>}>
    <View style={styles.hero}>
      <Image source={mosaic.road} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
      <View style={styles.shade}>
        <Text style={s.eyebrow}>WINDING / {course.id}</Text>
        <Text accessibilityRole="header" style={s.title}>{course.name}</Text>
        <Text style={s.body}>{course.region}</Text>
      </View>
    </View>
    <CourseMap course={course} />
    {browse && <Text style={s.accent}>이 코스는 자료만 볼 수 있어요</Text>}
    <View style={styles.details}>
      <Text style={s.body}><Text style={s.accent}>{trip.entryLetter}　</Text>{trip.entry?.label ?? '진입점 미확인'}</Text>
      <Text style={s.body}><Text style={s.accent}>{trip.exitLetter}　</Text>{trip.exit?.label ?? '진출점 미확인'}</Text>
      <View style={styles.summary}>
        <Text style={s.caption} accessibilityLabel={trip.direction === 'AB' ? 'A 진입에서 B 진출 방향' : 'B 진입에서 A 진출 방향'}>
          {browse ? '자료 방향' : '기록 방향'} <Text style={s.accent}>{trip.label}</Text>
        </Text>
        {course.km != null && <Text style={s.caption} accessibilityLabel={`코스 길이 ${course.km.toFixed(1)}킬로미터`}>
          코스 {course.km.toFixed(1)} km
        </Text>}
      </View>
    </View>
    <SunLine at={trip.entry} compact />
    <View style={styles.menu}>
      <Pressable accessibilityRole="button" accessibilityLabel="진입점 방향" accessibilityState={{ disabled: !trip.guide }}
        disabled={!trip.guide} style={styles.item} onPress={() => { if (trip.guide) router.push(trip.guide); }}>
        <Text style={trip.guide ? s.name : s.caption}>진입점 방향</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="길 이야기" style={styles.item} onPress={() => setStory(true)}>
        <Text style={s.name}>길 이야기</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="정차 연습" style={styles.item} onPress={() => router.push('/codriver')}>
        <Text style={s.name}>정차 연습</Text>
      </Pressable>
    </View>
    <RoadConditions courseId={course.id} point={trip.entry ?? course.route[0]}>
      {course.route.length >= 2 && <TrafficBlock key={course.id} courseId={course.id} />}
    </RoadConditions>
    <Text style={s.caption}>출발 전 현지 통제 여부를 확인하세요.</Text>
    <Text style={s.caption}>공도에서는 교통 법규와 제한속도를 지켜 주세요.</Text>
    {!browse && <Text style={s.caption}>드라이브 일지에 경과·이동·정차 시간을 기록해요.</Text>}
    <View style={s.row}>
      {!!getAlertPlace(course.id)?.entry && <ActionButton label={destination ? '목적지 해제' : '이번 목적지로'}
        variant="secondary" disabled={!saved.canEdit} onPress={() => void saved.chooseTrip(destination ? null : course.id)} />}
      {!browse && <ActionButton label={course.reverseAllowed ? '방향 변경' : '코스 설정'} variant="secondary" onPress={openSettings} />}
    </View>
    <View style={s.row}>
      <ActionButton label="저장 목록" variant="secondary" onPress={() => router.navigate('/saved')} />
      {saved.status === 'error' && <ActionButton label="다시 읽기" variant="secondary" onPress={saved.retry} />}
    </View>
    {!!(saved.error || saved.writeError) && <Text style={s.caption} accessibilityRole="alert">{saved.error || saved.writeError}</Text>}
    {story && <Modal transparent onRequestClose={() => setStory(false)}>
      <View style={[styles.backdrop, { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md,
        paddingLeft: insets.left + space.md, paddingRight: insets.right + space.md }]}>
        <View style={[s.panel, { maxHeight: '100%', gap: space.md }]}>
          <ScrollView contentContainerStyle={styles.details}>
            <Text style={s.eyebrow}>ROAD STORY / {course.id}</Text>
            <Text accessibilityRole="header" style={s.title}>{course.name}</Text>
            {!!storyLine && <Text style={s.accent}>{storyLine}</Text>}
            <Text style={s.body}>{course.summary}</Text>
            <Text style={s.name}>자료 출처</Text>
            <Fact label="진출입 자료" value={endpointStatus(course)} />
            <Fact label="자료 기준 방향 (A → B)" value={course.directionKnown ? course.direction : '방향 미확인'} />
            <Text style={s.body}>{course.credit}</Text>
            <Text style={s.caption}>라이선스 · {course.license}</Text>
            <Text style={s.caption}>원본 · {course.src}</Text>
          </ScrollView>
          <View style={s.row}><ActionButton label="닫기" onPress={() => setStory(false)} /></View>
        </View>
      </View>
    </Modal>}
  </WindingPage>;
}

const styles = StyleSheet.create({
  hero: { minHeight: 144, justifyContent: 'flex-end', borderWidth: 1, borderColor: color.line },
  shade: { backgroundColor: color.ink + 'A6', paddingHorizontal: space.lg, paddingVertical: space.sm },
  details: { gap: space.sm },
  summary: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.xs },
  menu: { flexDirection: 'row', gap: 1, backgroundColor: color.line, borderWidth: 1, borderColor: color.line },
  item: { flex: 1, minHeight: minTarget, alignItems: 'center', justifyContent: 'center', backgroundColor: color.base },
  backdrop: { flex: 1, backgroundColor: color.ink + 'D9', justifyContent: 'center' },
});
