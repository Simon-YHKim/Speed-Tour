import { router } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { art } from '@/kit';
import { space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { ModeCard } from '@/ui/ModeCard';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

/**
 * G03 모드 선택. Both categories keep the same rank on screen; circuit (C01–C09) is phase 2, so its
 * card stays but says it is not open yet (DECISIONS 26.12.07 21:47).
 */
export default function ModeSelect() {
  const { width, height } = useWindowDimensions();
  const wide = width > height || width >= 720;

  return (
    <Screen>
      <SectionTitle>MODE SELECT</SectionTitle>
      <Eyebrow>주행 모드</Eyebrow>
      <Title>어디를 달릴까요?</Title>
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
          image={art.mountainPass}
          onPress={() => router.push('/winding')}
        />
      </View>
      <View style={styles.actions}>
        <ActionButton label="주변 지도" onPress={() => router.push('/nearby')} />
        <ActionButton label="내 기록" variant="secondary" onPress={() => router.navigate('/records')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cards: { flex: 1, gap: space.md, marginTop: space.lg, marginHorizontal: space.lg },
  cardsWide: { flexDirection: 'row' },
  actions: { flexDirection: 'row', gap: space.md, margin: space.lg },
});
