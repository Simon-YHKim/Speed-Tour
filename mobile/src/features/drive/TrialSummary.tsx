import { useState } from 'react';
import { Text, View } from 'react-native';

import type { TrialReport } from '@/codriver/rehearsal';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';
import { duration } from './useDrive';

export function TrialSummary({ report }: { report: TrialReport }) {
  const [expanded, setExpanded] = useState(false);
  const { events, pairs, sensorPairs, held } = report;
  return <View style={s.panel}>
    <Text style={s.name} accessibilityRole="header">코드라이버 무음 검증</Text>
    <Text style={s.caption}>주행 중에는 읽지 않았어요. 코스 모양으로 추정한 굽이와 예고 시점이에요.</Text>
    <Text style={s.body}>위치 확인 {pairs}회 · 센서 함께 사용 {sensorPairs}회 · 보류 {held}회</Text>
    {sensorPairs === 0 && <Text style={s.caption}>센서로 확인한 구간이 없어요. GPS만 사용했어요.</Text>}
    {!events.length && <Text style={s.body}>예고 시점을 통과한 굽이가 없어요.</Text>}
    {events.slice(0, expanded ? events.length : 5).map(event =>
      <View key={event.at}>
        <Text style={s.accent}>{duration(event.elapsedMs)}　{event.status} · {event.usedMotion ? 'GPS + 센서' : 'GPS'}{event.braking ? ' · 감속' : ''}</Text>
        <Text style={s.body}>{event.status === '예고'
          ? `${Math.max(10, Math.round(event.remaining / 10) * 10)}미터, ${event.side} 굽이.`
          : `${event.side} 굽이 · 읽을 시간이 부족해 건너뛰었어요.`}</Text>
      </View>)}
    {events.length > 5 && <ActionButton label={expanded ? '접기' : `전체 ${events.length}건 보기`}
      variant="secondary" onPress={() => setExpanded(!expanded)} />}
    <Text style={s.caption}>최근 100건까지 표시해요. 앱을 종료하거나 다음 일지를 시작하면 사라져요.</Text>
  </View>;
}
