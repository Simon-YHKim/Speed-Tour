import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Path, Polyline, Rect, Text as Label } from 'react-native-svg';
import { haversineKm, projectLocal, type Coordinate } from '@/geo/nearby';
import { color, space } from '@/theme';

type Course = { name: string; route: Coordinate[]; entry: Coordinate | null; exit: Coordinate | null };
type Ranges = readonly (readonly [number, number])[];

/** Project the fixed reference line independently from the current vehicle. Each
 * coloured portion is a distinct range of confirmed forward coverage. */
function projectCourse(course: Course, width: number, height: number, reverse: boolean) {
  const points = [...course.route, course.entry, course.exit].filter(p => p !== null);
  if (!points.length) return null;
  const origin = points[0];
  const xy = points.map(point => projectLocal(origin, point));
  const xs = xy.map(p => p.x), ys = xy.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min(Math.max(1, width - 40) / Math.max(0.001, maxX - minX),
    Math.max(1, height - 48) / Math.max(0.001, maxY - minY));
  function project(point: Coordinate) {
    const { x, y } = projectLocal(origin, point);
    return { x: width / 2 + (x - (maxX + minX) / 2) * scale, y: height / 2 - (y - (maxY + minY) / 2) * scale };
  }
  const route = reverse ? [...course.route].reverse() : course.route;
  let distance = 0;
  const line = route.map((p, i) => {
    if (i) distance += haversineKm(route[i - 1], p);
    return { ...project(p), km: distance };
  });
  function segment(start: number, end: number) {
    const out: string[] = [];
    const from = distance * start, to = distance * end;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      if (b.km <= from || b.km === a.km) continue;
      if (a.km >= to) break;
      function at(km: number) {
        const fraction = (km - a.km) / (b.km - a.km);
        return [a.x + fraction * (b.x - a.x), a.y + fraction * (b.y - a.y)].join(',');
      }
      if (!out.length) out.push(at(Math.max(a.km, from)));
      out.push(at(Math.min(b.km, to)));
    }
    return out.join(' ');
  }
  return { project, segment, reference: segment(0, 1) };
}

export function HudMap({ course, position, compact, reverse, circuit, height, muted, covered }: {
  course: Course; circuit?: string; position: Coordinate | null; compact?: boolean; reverse: boolean;
  height?: number | '100%'; muted?: boolean; covered?: Ranges;
}) {
  const [size, setSize] = useState({ width: 340, height: typeof height === 'number' ? height : compact ? 96 : 158 });
  const plot = useMemo(() => projectCourse(course, size.width, size.height, reverse), [course, size, reverse]);
  const portions = useMemo(() => covered?.map(([a, b]) => plot?.segment(a, b)).filter(Boolean), [plot, covered]);
  const vehicle = position && plot?.project(position);
  const accent = circuit ? color.circuit : color.winding;
  return <View style={[styles.map, { height: height ?? (compact ? 96 : 158) }]} accessible accessibilityRole="image"
    onLayout={({ nativeEvent: { layout: { width: w, height: h } } }) => {
      if (w > 0 && h > 0 && (w !== size.width || h !== size.height)) setSize({ width: w, height: h });
    }}
    accessibilityLabel={`${course.name}, 북쪽이 위, ${circuit ?? (reverse ? 'B에서 A' : 'A에서 B')}, ${position ? '차량 위치 수신' : '차량 위치 대기'}`}>
    <Svg width="100%" height="100%" viewBox={`0 0 ${size.width} ${size.height}`} accessible={false}>
      <Defs><Pattern id="roadGrid" width={24} height={24} patternUnits="userSpaceOnUse">
        <Path d="M 24 0 H 0 V 24" fill="none" stroke={color.line} />
      </Pattern></Defs>
      <Rect width="100%" height="100%" fill="url(#roadGrid)" opacity={0.5} />
      {!!plot?.reference && <Polyline points={plot.reference} fill="none" stroke={covered || muted ? color.mutedText : accent}
        opacity={covered || muted ? 0.65 : 1} strokeWidth={3} strokeLinejoin="round" />}
      {portions?.map((points, i) => <Polyline key={i} points={points} fill="none" stroke={accent}
        strokeWidth={3.5} strokeLinejoin="round" />)}
      {plot && !circuit && [course.entry, course.exit].map((p, i) => {
        if (!p) return null;
        const { x, y } = plot.project(p);
        return <Label key={i} x={x} y={y - 9} textAnchor="middle" fill={color.paper} fontSize={12}>{i === 0 ? 'A' : 'B'}</Label>;
      })}
      {plot && !muted && (circuit ? [course.route[0]] : [course.entry, course.exit]).map((p, i) => p &&
        <Circle key={i} cx={plot.project(p).x} cy={plot.project(p).y} r={4} fill={color.base} stroke={accent} strokeWidth={2} />)}
      {vehicle && <Circle cx={vehicle.x} cy={vehicle.y} r={6.5} fill={color.shared} stroke={color.base} strokeWidth={3} />}
    </Svg>
    <Text style={styles.north} accessible={false}>↑ N</Text>
  </View>;
}

const styles = StyleSheet.create({
  map: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  north: { position: 'absolute', top: space.xs, right: space.sm, fontSize: 12, color: color.mutedText },
});
