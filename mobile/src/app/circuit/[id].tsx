import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { catalog, trackFor } from '@/archive/catalog';
import { LayoutPicker } from '@/archive/LayoutPicker';
import { MissionMap } from '@/nearby/MissionMap';
import { missionVenues } from '@/nearby/missions';
import { useSaved } from '@/storage/useSaved';
import { CatalogOption } from '@/ui/CatalogOption';
import { SaveToggle } from '@/ui/SaveToggle';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

export default function CircuitPlace() {
  const { id, layout: initial } = useLocalSearchParams<{ id: string; layout?: string }>();
  const { bottom } = useSafeAreaInsets();
  const saved = useSaved();
  const venue = missionVenues.find(place => place.id === id && place.kind === 'circuit');
  const entry = catalog.find(v => v.id === venue?.id);
  const [selected, setSelected] = useState(initial ?? '');
  const layout = entry?.views.find(v => v.key === selected) ?? entry?.views[0];
  const track = venue && layout ? trackFor(venue.id, layout.key) : undefined;
  return <Screen circuit>
    <ScrollView contentContainerStyle={{ paddingBottom: bottom + space.lg }}>
      <SectionTitle circuit>CIRCUIT</SectionTitle>
      <Eyebrow>서킷 · 장소 자료</Eyebrow>
      <Title>{venue?.name ?? '서킷을 찾을 수 없어요'}</Title>
      <View style={styles.body}>
        {venue && <>
          <Text style={styles.caption}>{[venue.country, venue.region].filter(Boolean).join(' · ')}</Text>
          {entry && <LayoutPicker venue={entry} selected={layout} onChange={v => setSelected(v.key)} />}
          <Text style={styles.bodyText}>{track?.gateId ? '임시 계측선 · 동의 후 참고 기록만 가능'
            : track ? '계측선 미확인 · 랩 없이 주행 화면만 사용' : '자료만 보기 · 자동 계측과 주행 화면은 제공하지 않아요.'}</Text>
          {track && <ActionButton variant="circuit" label="선택한 서킷 브리핑" onPress={() => router.push({
            pathname: '/circuit/briefing', params: { id: venue.id, layout: track.id },
          })} />}
          {venue.entryLabel && <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <CatalogOption label={saved.tripId === id ? '목적지 해제' : '목적지 지정'} disabled={!saved.canEdit}
                onPress={() => void saved.chooseTrip(saved.tripId === id ? null : id)} />
              <CatalogOption label="출입구 방향" onPress={() => router.push({ pathname: '/guide/[id]', params: { id } })} />
              <SaveToggle courseName={venue.name} saved={saved.savedIds.has(id)} disabled={!saved.canEdit}
                onChange={on => void saved.save(id, on)} />
            </View>
            {!!(saved.error || saved.writeError) && <Text style={styles.caption}>{saved.error || saved.writeError}</Text>}
          </>}
          <ActionButton label="도면과 출처" variant="secondary" onPress={() => router.push({
            pathname: '/archive/[id]', params: { id: venue.id, layout: layout?.key },
          })} />
          <MissionMap center={venue.point} active spanKm={24} height={215} results={[]} />
          <Text style={styles.bodyText}>{venue.summary}</Text>
          <Text style={styles.caption}>{venue.entryLabel ? `자료상 출입 지점 · ${venue.entryLabel}` : '지도 기준점 · 시설 대표 위치'}</Text>
          <Text style={styles.caption}>방문 전 시설 운영 여부와 출입 조건을 확인하세요.</Text>
          {!!venue.source && <Text selectable style={styles.caption}>{venue.source}</Text>}
        </>}
        <ActionButton label="지도 홈" variant="secondary" forward={false} onPress={() => router.navigate('/explore')} />
      </View>
    </ScrollView>
  </Screen>;
}

const styles = StyleSheet.create({
  body: { gap: space.md, margin: space.lg },
  caption: { color: color.mutedText, fontSize: font.secondary },
  bodyText: { color: color.paper, fontSize: font.body, lineHeight: 24 },
});
