import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { passArt } from '@/art';
import { passLight, sunLine } from '@/domain/sun/copy';
import { art } from '@/kit';
import type { useSaved } from '@/storage/useSaved';
import { useSun } from '@/sun/useSun';
import { color, font, minTarget, space } from '@/theme';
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
  const accent = color[venue.kind];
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

  return <View style={{ backgroundColor: color.panel }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${venue.name} 상세 보기, ${tag}, ${subtitle}`}
      onPress={details} style={[styles.art, { borderTopColor: accent }]}>
      <Image source={course ? passArt[passLight(sun?.state.phase ?? null)] : art.pitStraight}
        contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />
      <View style={styles.shade}>
        <Text style={[styles.tag, { backgroundColor: accent }]}>{tag}</Text>
        <Text style={styles.name}>{venue.name}</Text>
        <Text style={styles.sun}>{subtitle}</Text>
      </View>
    </Pressable>
    <View style={styles.body}>
      <View style={styles.info}>
        <Text style={styles.region} numberOfLines={2}>{region}</Text>
        {samePlace ? course?.km != null ? <>
          <Text style={styles.caption}>코스 길이</Text>
          <Text style={styles.distance}>{course.km.toFixed(1)} km</Text>
        </> : <Text style={styles.caption}>선택한 기준점</Text> : <>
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
    </View>
  </View>;
}

const styles = StyleSheet.create({
  art: { borderTopWidth: 3, minHeight: 137, justifyContent: 'flex-end', backgroundColor: color.topRail },
  shade: { paddingVertical: space.sm, paddingHorizontal: space.lg, alignItems: 'flex-start', gap: 3, backgroundColor: 'rgba(12,17,26,0.68)' },
  tag: { fontWeight: '800', paddingHorizontal: space.sm, paddingVertical: 2, color: color.ink, fontSize: 12 },
  name: { color: color.paper, fontSize: font.title, fontWeight: '800', letterSpacing: -1 },
  sun: { color: color.shared, fontSize: font.secondary, fontWeight: '700' },
  body: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  info: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  region: { flex: 1, color: color.paper, fontWeight: '700', fontSize: font.secondary },
  caption: { color: color.mutedText, fontSize: font.secondary },
  distance: { color: color.shared, fontSize: 21, fontFamily: font.display },
  row: { flexDirection: 'row', gap: space.sm, minHeight: minTarget },
});
