import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Polyline, Rect, Text as SvgText } from 'react-native-svg';

import { type Coordinate, projectLocal } from '@/geo/nearby';
import { color, font, space } from '@/theme';
import { type WindingCourse } from './catalog';

function fit(course: WindingCourse, small: boolean) {
  const width = small ? 76 : 360;
  const height = small ? 66 : 116;
  const padding = small ? 7 : 21;
  const points = small ? course.route : [...course.route, course.entry, course.exit].filter(p => p !== null);
  if (!points.length) return null;
  const origin = points[0];
  const xy = points.map(point => projectLocal(origin, point));
  const xs = xy.map(p => p.x);
  const ys = xy.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs);
  const bottom = Math.min(...ys), top = Math.max(...ys);
  const scale = Math.min((width - padding * 2) / Math.max(0.001, right - left),
    (height - padding * 2) / Math.max(0.001, top - bottom));
  function pixel({ x, y }: { x: number; y: number }) {
    return { x: width / 2 + (x - (left + right) / 2) * scale,
      y: height / 2 - (y - (bottom + top) / 2) * scale };
  }
  const pin = (point: Coordinate | null) => point && pixel(projectLocal(origin, point));
  return {
    width, height, entry: pin(course.entry), exit: pin(course.exit),
    line: xy.slice(0, course.route.length).map(point => {
      const { x, y } = pixel(point);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(' '),
  };
}

/** North-up plot. Only surveyed points can produce an endpoint marker. */
export function CourseMap({ course, small = false, compact = false }: {
  course: WindingCourse; small?: boolean; compact?: boolean;
}) {
  const plot = useMemo(() => fit(course, small), [course, small]);
  const hasLine = course.route.length >= 2;
  return (
    <View style={[styles.map, small ? styles.thumb : styles.full, compact && { height: 102 }]}
      accessible={!small} accessibilityRole="image" accessibilityLabel={`${course.name}, ${hasLine ? '전체 코스 선형, 북쪽이 위' : '경로 선 없음'}`}>
      {plot && <Svg width="100%" height="100%" viewBox={`0 0 ${plot.width} ${plot.height}`} accessible={false}>
        {!small && <>
          <Defs><Pattern id="grid" width={18} height={18} patternUnits="userSpaceOnUse">
            <Path d="M 18 0 H 0 V 18" fill="none" stroke={color.line} />
          </Pattern></Defs>
          <Rect width="100%" height="100%" fill="url(#grid)" opacity={0.5} />
        </>}
        {hasLine && <Polyline points={plot.line} fill="none" stroke={color.winding}
          strokeWidth={small ? 2 : 3} strokeLinejoin="round" strokeLinecap="round" />}
        {!small && [plot.entry, plot.exit].map((p, i) => p && <EndpointPin key={i} x={p.x} y={p.y} entry={i === 0} />)}
      </Svg>}
      {!small && <Text style={styles.north}>↑ N</Text>}
      {!hasLine && <Text style={styles.missing}>경로 선 없음</Text>}
    </View>
  );
}

function EndpointPin({ x, y, entry }: { x: number; y: number; entry: boolean }) {
  return <>
    {entry ? <Circle cx={x} cy={y} r={4.5} fill={color.paper} stroke={color.winding} strokeWidth={2} />
      : <Rect x={x - 4} y={y - 4} width={8} height={8} fill={color.winding} />}
    <SvgText x={x} y={y + (entry ? -9 : 17)} textAnchor="middle" fill={color.paper}
      fontSize={12} fontWeight="bold">{entry ? 'A' : 'B'}</SvgText>
  </>;
}

const styles = StyleSheet.create({
  map: { justifyContent: 'center', alignItems: 'center', backgroundColor: color.panel, borderColor: color.line, borderWidth: 1 },
  thumb: { width: 76, height: 66 },
  full: { width: '100%', height: 116 },
  north: { position: 'absolute', right: space.sm, top: space.xs, color: color.mutedText, fontSize: 11 },
  missing: { position: 'absolute', color: color.mutedText, fontSize: font.secondary, textAlign: 'center' },
});
