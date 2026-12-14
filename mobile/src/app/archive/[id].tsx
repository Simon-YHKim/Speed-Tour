import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { catalog, description } from '@/archive/catalog';
import { LayoutPicker } from '@/archive/LayoutPicker';
import { JournalPage } from '@/features/journal/JournalPage';
import { CatalogOption } from '@/ui/CatalogOption';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';

export default function ArchiveDetail() {
  const { id, layout } = useLocalSearchParams<{ id: string; layout?: string }>();
  const [credits, setCredits] = useState(false);
  const [key, setKey] = useState(layout ?? '');
  const venue = catalog.find(v => v.id === id);
  const view = venue?.views.find(v => v.key === key) ?? venue?.views[0];
  return <JournalPage title="자료 보기" onBack={() => router.canGoBack() ? router.back() : router.replace('/archive')} circuit={venue?.category === 'circuit'} section="COURSE PREVIEW" footer={<>
    <ActionButton label="다른 코스" variant="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/archive')} />
    {venue?.category === 'circuit' && venue.hasPoint && <ActionButton label="시설 보기"
      onPress={() => router.push({ pathname: '/circuit/[id]', params: { id: venue.id, layout: view?.key } })} />}
    {venue?.category === 'winding' && <ActionButton label="와인딩 정보"
      onPress={() => router.push({ pathname: '/winding/[id]', params: { id: venue.id } })} />}
  </>}>
    {!venue ? <Text style={s.body}>자료를 찾을 수 없어요.</Text> : <>
      <Text style={s.caption}>{venue.country} · {description(venue)}</Text>
      <Text style={s.title} accessibilityRole="header">{venue.name}</Text>
      {!!venue.summary && <Text style={s.body}>{venue.summary}</Text>}
      <LayoutPicker venue={venue} selected={view} onChange={v => setKey(v.key)} />
      <Text style={s.accent}>도감은 감상용이에요. 이 화면에서는 GPS 안내나 기록을 시작할 수 없어요.</Text>
      {!!view?.note && <Text style={s.body}>{view.note}</Text>}
      <CatalogOption label={credits ? '출처 접기' : '이 자료의 출처'} expanded={credits} onPress={() => setCredits(!credits)} />
      {credits && [view?.credit, view?.license, view?.src, venue.source].filter((v, i, list) => v && list.indexOf(v) === i)
        .map(v => <Text key={v} selectable style={s.caption}>{v}</Text>)}
      <ActionButton label="자료 출처" variant="secondary" onPress={() => router.push('/sources')} />
    </>}
  </JournalPage>;
}
