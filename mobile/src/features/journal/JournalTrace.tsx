import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Polyline, Rect } from 'react-native-svg';

import { maxGapMs } from '@/domain/drive';
import { projectLocal, type Coordinate } from '@/geo/nearby';
import { deleteJournalTrace, readJournalTrace, type Journal, type JournalTraceSample } from '@/storage/journal';
import { color, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';

import { ConfirmDeletion } from './ConfirmDeletion';
import { DriveReview } from './DriveReview';
import { useJournalQuery } from './useJournalQuery';

export function JournalTrace({ journal, route, refresh }: {
  journal: Journal; route: readonly Coordinate[]; refresh: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!journal.hasStoredTrace) return <View style={styles.section}>
    <Text style={s.name}>요약만 보관</Text>
    <Text style={s.caption}>{"구간별 시간과 속도는 '정밀 궤적 보관'을 켜고 달린 일지에서 볼 수 있어요."}</Text>
  </View>;
  return <View style={styles.section}>
    {journal.hasTrace
      ? <Pressable accessibilityRole="button" accessibilityLabel="정밀 궤적" accessibilityState={{ expanded }}
          style={styles.toggle} onPress={() => setExpanded(value => !value)}>
        <Text style={s.name}>관측한 구간 {expanded ? '접기' : '펼치기'}</Text>
        <Text style={s.caption}>{journal.unknown_ms > 0 || !journal.elapsed_complete ?
          '정밀 궤적 · 미확인 구간 있음' : '정밀 궤적 · 구간별 리뷰'}</Text>
      </Pressable>
      : <Text style={s.caption}>저장 동의가 해제된 궤적은 표시할 수 없어요.</Text>}
    {journal.hasTrace && expanded && <StoredTrace journal={journal} route={route} />}
    <ConfirmDeletion target="정밀 궤적" message="이 일지의 위치 기록만 지워요. 시간과 거리, 차량, 메모는 남아요."
      remove={async () => { await deleteJournalTrace(journal.session_id); refresh(); }} />
  </View>;
}

function StoredTrace({ journal, route }: { journal: Journal; route: readonly Coordinate[] }) {
  const id = journal.session_id;
  const load = useCallback(() => readJournalTrace(id), [id]);
  const { snapshot, reload } = useJournalQuery(load);
  if (snapshot.status === 'ready') {
    return snapshot.data.length
      ? <>
        <TraceMap route={route} trace={snapshot.data} />
        <Text accessibilityRole="header" style={s.name}>주행 리뷰</Text>
        <DriveReview samples={snapshot.data} route={route} venueId={journal.venue_id} reverse={journal.direction === 'BA'} />
      </>
      : <Text style={s.caption}>요약만 보관</Text>;
  }
  if (snapshot.status === 'loading') return <Text style={s.caption}>궤적을 여는 중…</Text>;
  return <>
    <Text accessibilityRole="alert" style={s.caption}>정밀 궤적을 불러오지 못했어요.</Text>
    <ActionButton label="궤적 다시 열기" variant="secondary" onPress={reload} />
  </>;
}

const width = 360, height = 170, padding = space.lg;

function projectTrace(route: readonly Coordinate[], trace: readonly JournalTraceSample[]) {
  const origin = route[0] ?? trace[0];
  let left = 0, right = 0, bottom = 0, top = 0;
  function project(point: Coordinate) {
    const xy = projectLocal(origin, point);
    left = Math.min(left, xy.x);
    right = Math.max(right, xy.x);
    bottom = Math.min(bottom, xy.y);
    top = Math.max(top, xy.y);
    return xy;
  }
  const line = route.map(project);
  const segments: ReturnType<typeof project>[][] = [];
  let previous: JournalTraceSample | undefined;
  for (const point of trace) {
    if (!previous || point.clock_epoch_id !== previous.clock_epoch_id || point.tick_ms - previous.tick_ms > maxGapMs) {
      segments.push([]);
    }
    segments[segments.length - 1].push(project(point));
    previous = point;
  }
  const scale = Math.min((width - padding * 2) / Math.max(0.001, right - left),
    (height - padding * 2) / Math.max(0.001, top - bottom));
  function pixel({ x, y }: ReturnType<typeof project>) {
    return { x: width / 2 + (x - (left + right) / 2) * scale, y: height / 2 - (y - (bottom + top) / 2) * scale };
  }
  return { line: line.map(pixel), segments: segments.map(segment => segment.map(pixel)) };
}

function TraceMap({ route, trace }: { route: readonly Coordinate[]; trace: readonly JournalTraceSample[] }) {
  const { line, segments } = useMemo(() => projectTrace(route, trace), [route, trace]);
  const points = (path: typeof line) => path.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  const caption = route.length >= 2 ? '코스 선과 저장된 주행 궤적, 북쪽이 위' : '저장된 주행 궤적, 북쪽이 위';
  return <View style={styles.map} accessible accessibilityRole="image" accessibilityLabel={caption}>
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} accessible={false}>
      <Defs><Pattern id="journalGrid" width={space.lg} height={space.lg} patternUnits="userSpaceOnUse">
        <Path d={`M ${space.lg} 0 H 0 V ${space.lg}`} fill="none" stroke={color.line} />
      </Pattern></Defs>
      <Rect width={width} height={height} fill="url(#journalGrid)" opacity={0.5} />
      {line.length >= 2 && <Polyline points={points(line)} stroke={color.disabled} strokeWidth={2} fill="none" />}
      {segments.map((segment, i) => segment.length === 1
        ? <Circle key={i} cx={segment[0].x} cy={segment[0].y} r={2} fill={color.winding} />
        : <Polyline key={i} points={points(segment)} stroke={color.winding} strokeWidth={3}
            strokeLinejoin="round" strokeLinecap="round" fill="none" />)}
    </Svg>
    <Text style={s.caption}>{caption}</Text>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  toggle: {
    minHeight: minTarget, minWidth: minTarget, justifyContent: 'center', paddingVertical: space.sm,
    gap: space.xs, borderBottomWidth: 1, borderColor: color.line,
  },
  map: { ...s.panel, padding: space.sm },
});
