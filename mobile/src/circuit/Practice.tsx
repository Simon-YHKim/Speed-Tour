import { useState } from 'react';
import { Text, View } from 'react-native';
import { HudMap } from '@/features/drive/HudMap';
import { color } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';
import { point, type Track } from './run';
import { inje } from './timing';

export function Practice({ track, close }: { track: Track; close: () => void }) {
  const [index, setIndex] = useState(0);
  const layout = inje.gatesByLayout[track.id as keyof typeof inje.gatesByLayout];
  const steps = [
    { label: '계측선 대기', location: null, text: '첫 정방향 통과 전에는 세션 시간만 흐릅니다.' },
    { label: 'LAP 1 시작', location: inje.centerLonLat, text: '출발선을 정방향으로 통과하면 첫 랩이 시작돼요.' },
    ...layout.completeness.map(check => ({ label: check.progress * 100 + '% 확인점', location: check.lonLat,
      text: '세 지점을 순서대로 지나야 완주를 확인할 수 있어요.' })),
    { label: '레이아웃 확인', location: layout.layoutIdentity.lonLat, text: '풀 코스와 북 코스가 갈라지는 구간입니다.' },
    { label: '두 번째 통과', location: inje.centerLonLat, text: '정방향으로 90% 이상 진행하고 확인점을 지나면 참고 랩으로 남아요.' },
  ];
  const current = steps[index];
  return <>
    <Text style={[s.name, { color: color.circuit }]}>모의 체험 · {index + 1} / {steps.length}</Text>
    <Text style={s.title}>{current.label}</Text>
    <HudMap course={{ name: '모의 체험', route: track.coords.map(point), entry: null, exit: null }}
      position={current.location ? point(current.location) : null} circuit={track.direction + ' · 모의'} compact={false} reverse={false} />
    <Text style={s.body}>{current.text}</Text>
    <Text style={s.caption}>도면과 확인점만 사용해요. 위치를 요청하거나 세션을 저장하지 않습니다.</Text>
    <View style={s.row}>
      <ActionButton label="이전" disabled={!index} variant="secondary" onPress={() => setIndex(index - 1)} />
      {index === steps.length - 1 ? <ActionButton label="체험 마치기" variant="circuit" onPress={close} /> :
        <ActionButton label="다음 지점" variant="circuit" onPress={() => setIndex(index + 1)} />}
    </View>
  </>;
}
