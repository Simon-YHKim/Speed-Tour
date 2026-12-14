import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { courseLine } from '@/domain/proximity/copy';
import { sunLine } from '@/domain/sun/copy';
import { art } from '@/kit';
import type { useSaved } from '@/storage/useSaved';
import { useSun } from '@/sun/useSun';
import { color, font, mosaic, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { SaveToggle } from '@/ui/SaveToggle';
import { findCourse, formatDistance, selectDirection } from '@/winding/catalog';
import type { MissionResult } from './missions';

export function featuredMission(results: MissionResult[], selectedId: string | null, tripId: string | null) {
  return results.find(row => row.venue.id === selectedId)
    ?? results.find(row => row.venue.id === tripId)
    ?? results.find(row => row.venue.kind === 'winding' && !row.venue.browseOnly && row.venue.entryLabel)
    ?? results[0];
}

export function TodayCard({ result, saved, selected, approximate, referenceId }: {
  referenceId?: string; result: MissionResult; saved: ReturnType<typeof useSaved>; selected: boolean; approximate: boolean;
}) {
  const { venue, km } = result;
  const course = findCourse(venue.id);
  const sun = useSun(course ? course.entry : null);
  const line = sun && sunLine(sun.state, sun.now);
  const tag = saved.tripId === venue.id ? '이번 목적지' : !course ? '서킷' : venue.browseOnly ? '자료만 보기' : selected ? '선택한 고갯길'
    : '오늘의 고갯길';
  const samePlace = referenceId === venue.id;
  const region = venue.region || venue.country;
  const subtitle = line ?? (course ? region : venue.entryLabel ?? '시설 대표 위치');
  const details = () => course
    ? router.push({ pathname: '/winding/[id]', params: { id: course.id } })
    : router.push({ pathname: '/circuit/[id]', params: { id: venue.id } });
  const openBrief = () => {
    if (!course || course.reverseAllowed) return details();
    router.push({ pathname: '/winding/[id]/briefing', params: selectDirection(course, 'AB').params });
  };

  const copy = courseLine(venue.id) ?? venue.summary;
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${venue.name} 상세 보기, ${tag}, ${subtitle}`}
      onPress={details} style={styles.art}>
      <Image source={course ? mosaic.road : art.pitStraight} contentFit="cover"
        style={StyleSheet.absoluteFill} accessible={false} />
      <View style={styles.shade}>
        <View style={styles.info}>
          <Text style={styles.kind}>{course ? 'WINDING' : 'CIRCUIT'} / {venue.id}</Text>
          {(!selected || saved.tripId === venue.id || venue.browseOnly) && <Text style={styles.tag}>{tag}</Text>}
        </View>
        <Text style={styles.name}>{venue.name}</Text>
      </View>
    </Pressable>
    <View style={[styles.info, styles.rule]}>
      <Text style={styles.region}>{course ? venue.browseOnly ? '자료만 보기' : course.reverseAllowed ? '방향 선택' : 'A → B · 편도'
        : venue.entryLabel ?? '시설 대표 위치'}</Text>
      {samePlace ? course?.km != null ?
        <Text accessibilityLabel={`코스 길이 ${course.km.toFixed(1)} km`} style={styles.distance}>{course.km.toFixed(1)} km</Text>
        : <Text style={styles.caption}>선택한 기준점</Text> : <>
        <Text style={styles.caption}>{referenceId ? '기준점에서 직선' : venue.entryLabel ? '진입점까지 직선' : '대표 위치까지 직선'}{approximate ? ' 약' : ''}</Text>
        <Text style={styles.distance}>{formatDistance(km)}</Text>
      </>}
    </View>
    <View style={styles.row}>
      <ActionButton label={!course ? '서킷 살펴보기' : course.reverseAllowed ? '방향 선택'
        : venue.browseOnly ? '자료만 보기' : '코스 브리핑'} onPress={openBrief} />
      {(course || venue.entryLabel) && <SaveToggle courseName={venue.name} saved={saved.savedIds.has(venue.id)}
        disabled={!saved.canEdit} onChange={on => void saved.save(venue.id, on)} />}
    </View>
    {!!(saved.error || saved.writeError) && <Text accessibilityRole="alert" style={styles.caption}>{saved.error || saved.writeError}</Text>}
    {!!copy && <Text style={styles.caption}>{copy}</Text>}
    {!!line && <Text style={styles.caption}>{line}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: space.sm, gap: space.sm },
  art: { minHeight: 200, justifyContent: 'flex-end', borderWidth: 1, borderColor: color.line, backgroundColor: color.topRail },
  shade: { padding: space.md, backgroundColor: 'rgba(12,17,26,0.58)' },
  kind: { flex: 1, fontFamily: font.display, fontSize: 22, color: color.paper },
  tag: { color: color.shared, fontSize: font.secondary, fontWeight: '700', flexShrink: 1 },
  name: { color: color.paper, fontSize: font.title, fontWeight: '800', letterSpacing: -1 },
  info: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rule: { minHeight: 44, borderBottomWidth: 1, borderColor: color.line, paddingHorizontal: space.xs, paddingBottom: space.xs },
  region: { flex: 1, color: color.paper, fontSize: font.secondary },
  caption: { color: color.mutedText, fontSize: font.secondary, flexShrink: 1 },
  distance: { color: color.paper, fontSize: 28, fontFamily: font.display },
  row: { flexDirection: 'row', gap: space.sm },
});
