import { Text, View } from 'react-native';

import { duration } from '@/features/drive/useDrive';
import { formatDuration, roundDriveTimes } from '@/format/duration';
import type { RoadSession } from '@/storage/sessions';
import { color, font, space } from '@/theme';
import { formatDistance } from '@/winding/catalog';
import { s } from '@/winding/WindingPage';

const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' });
const dateTime = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeStyle: 'short' });

export const driveDate = (ms: number) => date.format(ms);
export const driveDateTime = (ms: number) => dateTime.format(ms);
export const elapsedLabel = (row: Pick<RoadSession, 'elapsed_complete'>) =>
  row.elapsed_complete ? '경과 시간' : '확인된 구간 합계';

export function observedDistance(m: number) {
  const visual = formatDistance(m / 1000);
  return { visual, spoken: visual.replace(/ km$/, '킬로미터').replace(/ m$/, '미터') };
}

export function sessionDirection(direction: RoadSession['direction']) {
  if (direction === 'BA') return { visual: 'B → A', spoken: 'B에서 A' };
  if (direction === 'AB') return { visual: 'A → B', spoken: 'A에서 B' };
  return { visual: '—', spoken: '방향 미확인' };
}

export function JournalFact({ label, value, spoken = value }: { label: string; value: string; spoken?: string }) {
  return <View accessible accessibilityRole="text" accessibilityLabel={`${label}, ${spoken}`} style={s.fact}>
    <Text style={s.caption}>{label}</Text>
    <Text style={s.factValue}>{value}</Text>
  </View>;
}

export function UnknownTimeNote() {
  return <Text style={s.caption}>미확인 = 위치 신호가 끊겨 이동·정차를 알 수 없던 시간이에요.</Text>;
}

export function JournalSummary({ row, large = false }: { row: RoadSession; large?: boolean }) {
  const times = roundDriveTimes(row);
  const distance = observedDistance(row.distance_m);
  const elapsed = formatDuration(times.elapsed * 1000);
  const parts = [
    { label: '이동', ms: times.moving * 1000 },
    { label: '정차', ms: times.stopped * 1000 },
    { label: '미확인', ms: times.unknown * 1000 },
  ];
  return <>
    {large && <View style={s.panel} accessible accessibilityRole="text" accessibilityLabel={`${elapsedLabel(row)}, ${elapsed}`}>
      <Text style={s.caption}>{elapsedLabel(row)}</Text>
      <Text style={{ fontFamily: font.display, color: color.paper, fontSize: space.xxxl, fontVariant: ['tabular-nums'] }}>
        {duration(times.elapsed * 1000)}
      </Text>
    </View>}
    <View>
      {!large && <JournalFact label={elapsedLabel(row)} value={elapsed} />}
      {times.elapsed > 0 && <View style={{ height: 7, flexDirection: 'row', marginVertical: space.sm }} accessible={false}>
        {parts.map(({ label, ms }, index) => ms > 0 && <View key={label}
          style={{ flex: ms, backgroundColor: [color.winding, color.paper, color.disabled][index] }} />)}
      </View>}
      {parts.map(({ label, ms }) => <JournalFact key={label} label={label}
        value={large ? duration(ms) : formatDuration(ms)} spoken={formatDuration(ms)} />)}
      <JournalFact label="관측 거리" value={distance.visual} spoken={distance.spoken} />
    </View>
    <UnknownTimeNote />
  </>;
}
