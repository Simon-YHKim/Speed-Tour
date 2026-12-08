import { useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Polyline, Text as SvgText } from 'react-native-svg';

import { reviewDrive, type DriveReview as Review, type ReviewSegment } from '@/domain/review';
import { duration } from '@/features/drive/useDrive';
import { formatDuration } from '@/format/duration';
import type { Coordinate } from '@/geo/nearby';
import { readJournalTrace, type Journal } from '@/storage/journal';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';

import { useJournalQuery } from './useJournalQuery';

/** Kit rule: public-road records have no laps or rankings, so this reviews one drive and compares it with nothing. */
export function DriveReview({ journal, route }: { journal: Journal; route: readonly Coordinate[] }) {
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={s.name}>주행 리뷰</Text>
    {journal.hasTrace
      ? <StoredReview id={journal.session_id} route={route} reverse={journal.direction === 'BA'} />
      : <Text style={s.caption}>{journal.hasStoredTrace
        ? '저장 동의가 해제된 궤적이라 리뷰를 만들 수 없어요.'
        : "구간별 시간과 속도는 '정밀 궤적 보관'을 켜고 달린 일지에서 볼 수 있어요."}</Text>}
  </View>;
}

function StoredReview({ id, route, reverse }: { id: string; route: readonly Coordinate[]; reverse: boolean }) {
  const load = useCallback(() => readJournalTrace(id), [id]);
  const { snapshot, reload } = useJournalQuery(load);
  const samples = snapshot.status === 'ready' ? snapshot.data : null;
  const review = useMemo(() => samples && reviewDrive(reverse ? [...route].reverse() : route, samples),
    [samples, route, reverse]);
  if (snapshot.status === 'loading') return <Text style={s.caption}>리뷰를 만드는 중…</Text>;
  if (snapshot.status === 'error') return <>
    <Text accessibilityRole="alert" style={s.caption}>저장된 궤적을 불러오지 못했어요.</Text>
    <ActionButton label="리뷰 다시 만들기" variant="secondary" onPress={reload} />
  </>;
  if (!review) return <Text style={s.caption}>코스 선이 없어 구간을 나눌 수 없어요.</Text>;
  if (review.avgKmh === null) return <Text style={s.caption}>코스 위에서 받은 좋은 위치 신호가 없어 리뷰를 만들 수 없어요.</Text>;
  return <>
    <ReviewTotals review={review} />
    <SpeedChart review={review} />
    <View accessibilityRole="list">
      {review.segments.map((segment, i) => <SegmentRow key={i} segment={segment} />)}
    </View>
    <Text style={s.caption}>속도는 저장된 위치로 5초마다 계산했어요. 신호가 끊긴 곳은 비워 뒀어요.</Text>
    <Text style={s.caption}>이번 주행만 돌아봐요. 다른 주행과 비교하거나 순위를 매기지 않아요.</Text>
  </>;
}

const kmh = (value: number | null) => value === null ? '—' : String(Math.round(value));
const km = (m: number) => {
  const value = m / 1000;
  return Number.isInteger(Math.round(value * 10) / 10) ? String(Math.round(value)) : value.toFixed(1);
};

function ReviewTotals({ review }: { review: Review }) {
  const facts = [
    { label: '리뷰한 시간', value: duration(review.observedMs), spoken: formatDuration(review.observedMs) },
    { label: '평균', value: `${kmh(review.avgKmh)} km/h`, spoken: `시속 ${kmh(review.avgKmh)}킬로미터` },
    { label: '최고', value: `${kmh(review.maxKmh)} km/h`, spoken: `시속 ${kmh(review.maxKmh)}킬로미터` },
    { label: '신호 끊김', value: `${review.gaps}곳`, spoken: `${review.gaps}곳` },
  ];
  return <View style={styles.totals}>
    {facts.map(fact => <View key={fact.label} style={styles.total} accessible accessibilityRole="text"
      accessibilityLabel={`${fact.label}, ${fact.spoken}`}>
      <Text style={s.caption}>{fact.label}</Text>
      <Text style={styles.number}>{fact.value}</Text>
    </View>)}
  </View>;
}

const width = 360, height = 180, left = 34, right = 10, top = 12, bottom = 26;

export function chartScale(review: Pick<Review, 'lengthM' | 'maxKmh'>) {
  const topKmh = Math.max(40, Math.ceil((review.maxKmh ?? 0) / 20) * 20);
  const lengthKm = review.lengthM / 1000;
  const stepKm = lengthKm <= 12 ? 1 : lengthKm <= 30 ? 5 : 10;
  return { topKmh, stepKm };
}

function SpeedChart({ review }: { review: Review }) {
  const { topKmh, stepKm } = chartScale(review);
  const x = (m: number) => left + m / review.lengthM * (width - left - right);
  const y = (value: number) => top + (1 - Math.min(value, topKmh) / topKmh) * (height - top - bottom);
  const ticks: number[] = [];
  for (let k = 0; k * 1000 * stepKm <= review.lengthM; k++) ticks.push(k * stepKm);
  const label = `거리별 속도 그래프. 코스 ${km(review.lengthM)}킬로미터, 평균 시속 ${kmh(review.avgKmh)}, ` +
    `최고 시속 ${kmh(review.maxKmh)}, 신호 끊김 ${review.gaps}곳`;
  return <View style={styles.chart} accessible accessibilityRole="image" accessibilityLabel={label}>
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} accessible={false}>
      {[0, topKmh / 2, topKmh].map(value => <Line key={value} x1={left} x2={width - right} y1={y(value)} y2={y(value)}
        stroke={color.line} strokeWidth={1} />)}
      {[0, topKmh / 2, topKmh].map(value => <SvgText key={`y${value}`} x={left - 6} y={y(value) + 4} fontSize={11}
        fill={color.mutedText} textAnchor="end">{String(value)}</SvgText>)}
      {ticks.map(k => <SvgText key={`x${k}`} x={x(k * 1000)} y={height - 8} fontSize={11} fill={color.mutedText}
        textAnchor="middle">{String(k)}</SvgText>)}
      <SvgText x={width - right} y={height - 8} fontSize={11} fill={color.mutedText} textAnchor="end">km</SvgText>
      {review.lines.map((line, i) => line.length === 1
        ? <Line key={i} x1={x(line[0].alongM) - 2} x2={x(line[0].alongM) + 2} y1={y(line[0].kmh)} y2={y(line[0].kmh)}
            stroke={color.winding} strokeWidth={3} strokeLinecap="round" />
        : <Polyline key={i} points={line.map(p => `${x(p.alongM).toFixed(1)},${y(p.kmh).toFixed(1)}`).join(' ')}
            stroke={color.winding} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" fill="none" />)}
    </Svg>
    <Text style={s.caption}>세로 km/h · 가로 출발점부터 거리(km)</Text>
  </View>;
}

function SegmentRow({ segment }: { segment: ReviewSegment }) {
  const range = `${km(segment.fromM)}–${km(segment.toM)} km`;
  const time = segment.observedMs > 0 ? duration(segment.observedMs) : '—';
  const speed = `평균 ${kmh(segment.avgKmh)} · 최고 ${kmh(segment.maxKmh)}`;
  const spoken = [`${km(segment.fromM)}에서 ${km(segment.toM)}킬로미터 구간`,
    segment.observedMs > 0 ? formatDuration(segment.observedMs) : '기록 없음',
    segment.avgKmh !== null && `평균 시속 ${kmh(segment.avgKmh)}`,
    segment.maxKmh !== null && `최고 시속 ${kmh(segment.maxKmh)}`,
    segment.gap && '신호 끊김 있음'].filter(Boolean).join(', ');
  return <View style={styles.row} accessible accessibilityRole="text" accessibilityLabel={spoken}>
    <Text style={[s.caption, styles.range]}>{range}</Text>
    <Text style={styles.time}>{time}</Text>
    <View style={styles.speed}>
      <Text style={s.caption}>{speed}</Text>
      {segment.gap && <Text style={s.accent}>신호 끊김</Text>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  total: { ...s.panel, flexGrow: 1, minWidth: 140, padding: space.md },
  number: { color: color.paper, fontSize: font.title, fontWeight: '800', fontVariant: ['tabular-nums'] },
  chart: { ...s.panel, padding: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, paddingVertical: space.sm,
    borderBottomWidth: 1, borderBottomColor: color.line },
  range: { minWidth: 88 },
  time: { minWidth: 56, color: color.paper, fontSize: font.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
  speed: { flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.sm },
});
