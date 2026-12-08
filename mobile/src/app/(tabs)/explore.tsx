import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { passArt } from '@/art';
import { passLight, sunLine } from '@/domain/sun/copy';
import { RADIUS_KM } from '@/geo/nearby';
import { useLastKnownPosition } from '@/geo/useLastKnownPosition';
import { art } from '@/kit';
import { usePreferences } from '@/proximity/usePreferences';
import { useSaved } from '@/storage/useSaved';
import { useSun } from '@/sun/useSun';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { ModeCard } from '@/ui/ModeCard';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';
import { SunLine } from '@/ui/SunLine';
import { findCourse, formatDistance, listCourses } from '@/winding/catalog';

/** Light for the home art when no course or position is known yet: central Seoul. */
const ART_FALLBACK = { lat: 37.5665, lon: 126.978 };

/**
 * G03 모드 선택. Both categories keep the same rank on screen; circuit (C01–C09) is phase 2, so its
 * card stays but says it is not open yet (DECISIONS 26.12.07 21:47). Above them: today's pass (the
 * trip destination or the nearest pass) with the sun at its entry, and a prompt to turn on nearby
 * alerts while they are off (persona simulation 26.12.08: first run never reached G02).
 */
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
  const sun = useSun(today?.entry ?? position ?? ART_FALLBACK);
  const todaySun = today?.entry && sun ? sunLine(sun.state, sun.now) : null;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionTitle>MODE SELECT</SectionTitle>
        <Eyebrow>주행 모드</Eyebrow>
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
            <Text style={styles.name}>근처 고갯길 알림이 꺼져 있어요</Text>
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
            subtitle="레이아웃과 랩 기록"
            image={art.pitStraight}
            unavailable="다음 업데이트에서 열려요"
            onPress={() => {}}
          />
          <ModeCard
            mode="winding"
            tag="WINDING ROAD"
            title="와인딩 로드"
            subtitle="고갯길과 드라이브 일지"
            image={passArt[passLight(sun?.state.phase ?? null)]}
            onPress={() => router.push('/winding')}
          />
        </View>
      </ScrollView>
      <View style={styles.actions}>
        <ActionButton label="주변 지도" onPress={() => router.push('/nearby')} />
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
