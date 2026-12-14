import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { catalog, trackFor } from '@/archive/catalog';
import { drawingName, LayoutPicker } from '@/archive/LayoutPicker';
import { CircuitPage } from '@/circuit/CircuitPage';
import { canTime } from '@/circuit/run';
import { MissionMap } from '@/nearby/MissionMap';
import { missionVenues } from '@/nearby/missions';
import { useSaved } from '@/storage/useSaved';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogOption } from '@/ui/CatalogOption';
import { SaveToggle } from '@/ui/SaveToggle';
import { s } from '@/winding/WindingPage';

function Support({ title, value }: { title: string; value?: string }) {
  return <View style={styles.cell}>
    <Text style={s.caption}>{title}</Text>
    <Text style={[s.name, { color: value ? color.shared : color.mutedText }]}>{value || '미지원'}</Text>
  </View>;
}

export default function CircuitPlace() {
  const { id, layout: initial } = useLocalSearchParams<{ id: string; layout?: string }>();
  const saved = useSaved();
  const venue = missionVenues.find(place => place.id === id && place.kind === 'circuit');
  const entry = catalog.find(v => v.id === venue?.id);
  const [selected, setSelected] = useState(initial);
  const [details, setDetails] = useState(false);
  const layout = entry?.views.find(v => v.key === selected || v.key === id + '::' + selected)
    ?? entry?.views.find(v => trackFor(id, v.key)) ?? entry?.views[0];
  const track = layout && trackFor(id, layout.key);
  const timed = track && canTime(track);
  const km = track?.km.toFixed(3) ?? layout?.label.match(/([\d.]+)\s*km$/i)?.[1];
  const name = layout && drawingName(layout);
  const open = (mode: 'ready' | 'demo') => {
    if (track) router.push({ pathname: '/circuit/briefing', params: { id, layout: track.id, mode } });
  };
  const archive = () => router.push({ pathname: '/archive/[id]', params: { id, layout: layout?.key } });
  const back = () => router.canGoBack() ? router.back() : router.replace('/explore');
  return <CircuitPage title="서킷 브리핑" onBack={back} section={id === 'KR-INJE' ? 'CIRCUIT / INJE' : 'CIRCUIT'}
    footer={!venue ? <ActionButton label="탐색으로" onPress={back} /> : track ? <>
      <ActionButton label="현장 세션 준비" forward={false} onPress={() => open('ready')} />
      {timed && <ActionButton label="7장면 체험으로 살펴보기" variant="secondary" forward={false} onPress={() => open('demo')} />}
    </> : <ActionButton label={!layout ? '자료 보기' : id === 'KR-INJE' ? name + ' 도면 확대' : '도면 보기'} onPress={archive} />}>
    <Text style={s.title} accessibilityRole="header">{venue?.name ?? '서킷을 찾을 수 없어요'}</Text>
    {venue && <>
      {entry && <LayoutPicker briefing venue={entry} selected={layout} onChange={v => setSelected(v.key)} />}
      {layout && <View style={s.fact}>
        <View style={styles.name}>
          <Text style={s.caption}>{name}</Text>
          <Text style={s.body}>{track?.direction || layout.dir || layout.type}</Text>
        </View>
        {!!km && <Text style={s.caption}><Text style={styles.distance}>{km}</Text> km</Text>}
      </View>}
      <View style={s.row}>
        <Support title="도면" value={layout && '보기 가능'} />
        <Support title="현장 HUD" value={track && '지원'} />
        <Support title="계측" value={timed ? '임시 · 선택' : undefined} />
      </View>
      <Text style={s.caption} accessibilityLiveRegion="polite">{timed ? '임시 계측은 개인 최고 기록에서 제외됩니다.' :
        track ? '계측선이 확인되지 않아 속도와 미니맵을 표시하고 세션 경과만 저장해요.' :
          (layout?.key === 'KR-INJE::south' ? '남 코스는 도면만 볼 수 있어요. ' : '') + '현장 HUD와 계측은 지원하지 않습니다.'}</Text>
      {venue.entryLabel && <>
        <View style={styles.options}>
          <CatalogOption label={saved.tripId === id ? '목적지 해제' : '이번 목적지로'} disabled={!saved.canEdit}
            onPress={() => void saved.chooseTrip(saved.tripId === id ? null : id)} />
          <CatalogOption label="출입구 방향" onPress={() => router.push({ pathname: '/guide/[id]', params: { id } })} />
          <SaveToggle courseName={venue.name} saved={saved.savedIds.has(id)} disabled={!saved.canEdit}
            onChange={on => void saved.save(id, on)} />
        </View>
        {!!(saved.error || saved.writeError) && <Text style={s.caption}>{saved.error || saved.writeError}</Text>}
      </>}
      {track?.id === 'KR-INJE::full' && <ActionButton label="코드라이버 정차 연습" variant="secondary"
        onPress={() => router.push({ pathname: '/codriver', params: { kind: 'circuit' } })} />}
      <CatalogOption label={details ? '시설 정보 닫기' : '시설 정보와 출처'} expanded={details} onPress={() => setDetails(!details)} />
      {details && <>
        <Text style={s.caption}>{[venue.country, venue.region].filter(Boolean).join(' · ')}</Text>
        <MissionMap center={venue.point} active spanKm={24} height={215} results={[]} />
        <Text style={s.body}>{venue.summary}</Text>
        <Text style={s.caption}>{venue.entryLabel ? '자료상 출입 지점 · ' + venue.entryLabel : '지도 기준점 · 시설 대표 위치'}</Text>
        <Text style={s.caption}>방문 전 시설 운영 여부와 출입 조건을 확인하세요.</Text>
        {!!venue.source && <Text selectable style={s.caption}>{venue.source}</Text>}
        <ActionButton label="도면과 출처" variant="secondary" onPress={archive} />
      </>}
    </>}
  </CircuitPage>;
}

const styles = StyleSheet.create({
  cell: { flex: 1, gap: space.xs, paddingVertical: space.sm, alignItems: 'center', borderColor: color.line, borderWidth: 1 },
  name: { flexGrow: 1, flexShrink: 1 },
  distance: { color: color.paper, fontFamily: font.display, fontSize: 38 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
