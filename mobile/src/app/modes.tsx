import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { sunLine } from '@/domain/sun/copy';
import { RADIUS_KM } from '@/geo/nearby';
import { useLastKnownPosition } from '@/geo/useLastKnownPosition';
import { art } from '@/kit';
import { usePreferences } from '@/proximity/usePreferences';
import { useSaved } from '@/storage/useSaved';
import { useSun } from '@/sun/useSun';
import { color, font, minTarget, mosaic, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { ModeCard } from '@/ui/ModeCard';
import { Screen, SectionTitle, Title } from '@/ui/Screen';
import { SunLine } from '@/ui/SunLine';
import { findCourse, formatDistance, listCourses } from '@/winding/catalog';

export default function ModeSelect() {
  const { width, height } = useWindowDimensions();
  const wide = width > height || width >= 720;
  const position = useLastKnownPosition();
  const { tripId } = useSaved();
  const { values } = usePreferences();

  const trip = tripId ? findCourse(tripId) : undefined;
  const nearest = !trip && position
    ? listCourses(position).find(row => row.distanceKm !== null && row.distanceKm <= RADIUS_KM) : undefined;
  const today = trip ?? nearest?.course;
  const basis = trip ? '이번 목적지' : nearest?.distanceKm != null ? `가까운 고갯길 · ${formatDistance(nearest.distanceKm)}` : '';
  const sun = useSun(today?.entry ?? null);
  const todaySun = today?.entry && sun ? sunLine(sun.state, sun.now) : null;

  return (
    <Screen title="주행 모드" onBack={() => router.canGoBack() ? router.back() : router.navigate('/explore')}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionTitle>MODE SELECT</SectionTitle>
        <Title>어디를 달릴까요?</Title>
        {today && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={[`오늘의 고갯길, ${today.name}`, basis, todaySun].filter(Boolean).join(', ')}
            onPress={() => router.push({ pathname: '/winding/[id]', params: { id: today.id } })}
            style={({ pressed }) => [styles.panel, styles.today, pressed && styles.pressed]}
          >
            <Text style={styles.kicker}>오늘의 고갯길</Text>
            <View style={styles.todayLine}>
              <Text style={styles.name}>{today.name}</Text>
              <Text style={styles.caption}>{basis}</Text>
            </View>
            <SunLine at={today.entry} compact />
          </Pressable>
        )}
        {values?.near_enabled === 0 && (
          <View style={[styles.panel, styles.alert]}>
            <Text style={styles.name}>근처 코스 알림이 꺼져 있어요</Text>
            <Text style={styles.caption}>위치는 기기 안에서만 계산해 알려 드려요</Text>
            <View style={styles.alertAction}>
              <ActionButton label="알림 켜기" variant="secondary" onPress={() => router.push('/permissions')} />
            </View>
          </View>
        )}
        <View style={[styles.cards, wide && styles.cardsWide]}>
          <ModeCard
            mode="circuit"
            tag="CIRCUIT"
            title="서킷"
            subtitle="지도에서 서킷 보기"
            image={art.pitStraight}
            onPress={() => router.navigate({ pathname: '/explore', params: { type: 'circuit', view: 'map' } })}
          />
          <ModeCard
            mode="winding"
            tag="WINDING ROAD"
            title="와인딩 로드"
            subtitle="지도에서 고갯길 보기"
            image={mosaic.road}
            onPress={() => router.navigate({ pathname: '/explore', params: { type: 'winding', view: 'map' } })}
          />
        </View>
        <View style={styles.actions}>
          <ActionButton label="전체 와인딩" variant="secondary" onPress={() => router.push('/winding')} />
          <ActionButton label="전체 서킷" variant="secondary" onPress={() => router.push({ pathname: '/archive', params: { filter: 'circuit' } })} />
        </View>
        <View style={styles.actions}>
          <ActionButton label="코스 아카이브" variant="secondary" onPress={() => router.push('/archive')} />
        </View>
      </ScrollView>
      <View style={styles.actions}>
        <ActionButton label="지도 홈" onPress={() => router.navigate('/explore')} />
        <ActionButton label="내 기록" variant="secondary" onPress={() => router.navigate('/records')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: space.lg },
  panel: {
    gap: space.xs,
    marginTop: space.lg,
    marginHorizontal: space.lg,
    padding: space.md,
    backgroundColor: color.panel,
    borderWidth: 1,
    borderColor: color.line,
    borderLeftWidth: 5,
  },
  today: { minHeight: minTarget, borderLeftColor: color.winding },
  alert: { borderLeftColor: color.shared },
  alertAction: { flexDirection: 'row', marginTop: space.sm },
  pressed: { opacity: 0.85 },
  kicker: { fontSize: 12, letterSpacing: 2, color: color.winding, fontWeight: '700' },
  todayLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: space.sm },
  name: { fontSize: font.body, fontWeight: '800', color: color.paper },
  caption: { fontSize: font.secondary, color: color.mutedText },
  cards: { gap: space.md, marginTop: space.lg, marginHorizontal: space.lg },
  cardsWide: { flexDirection: 'row' },
  actions: { flexDirection: 'row', gap: space.md, margin: space.lg },
});
