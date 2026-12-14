import { useMemo } from 'react';
import { View, Text } from 'react-native';
import Svg, { Circle, Defs, Pattern, Path, Polyline, Rect, Text as Label } from 'react-native-svg';
import { projectLocal, type Coordinate } from '@/geo/nearby';
import { color } from '@/theme';
import { s } from '@/winding/WindingPage';


export function HudMap({ course, position, compact, reverse, circuit }: {
  course: { name: string; route: Coordinate[]; entry: Coordinate | null; exit: Coordinate | null };
  circuit?: string; position: Coordinate | null; compact: boolean; reverse: boolean;
}) {
  const height = compact ? 96 : 158;
  const plot = useMemo(() => {
    const points = [...course.route, course.entry, course.exit].filter(p => p !== null);
    if (!points.length) return null;
    const origin = points[0];
    const xy = points.map(point => projectLocal(origin, point));
    const xs = xy.map(p => p.x), ys = xy.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const scale = Math.min(296 / Math.max(0.001, maxX - minX), (height - 38) / Math.max(0.001, maxY - minY));
    const project = (point: Coordinate) => {
      const { x, y } = projectLocal(origin, point);
      return { x: 170 + (x - (maxX + minX) / 2) * scale, y: height / 2 - (y - (maxY + minY) / 2) * scale };
    };
    const route = course.route.map(project);
    const i = Math.floor(route.length / 3);
    const start = route[i], end = route[i + 1];
    const arrow = start && end ? { x: start.x, y: start.y,
      angle: Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI + (reverse ? 180 : 0) } : null;
    return { project, arrow, line: route.map(p => `${p.x},${p.y}`).join(' ') };
  }, [course, height, reverse]);
  const vehicle = position && plot?.project(position);
  return <View style={[s.panel, { padding: 6 }, circuit ? { borderLeftColor: color.circuit } : null]} accessible accessibilityRole="image"
    accessibilityLabel={`${course.name}, 북쪽이 위, ${circuit ?? (reverse ? 'B에서 A' : 'A에서 B')}, ${position ? '차량 위치 수신' : '차량 위치 대기'}`}>
    <Svg width="100%" height={height} viewBox={`0 0 340 ${height}`} accessible={false}>
      <Defs><Pattern id="roadGrid" width={18} height={18} patternUnits="userSpaceOnUse">
        <Path d="M 18 0 H 0 V 18" fill="none" stroke={color.line} />
      </Pattern></Defs>
      <Rect width={340} height={height} fill="url(#roadGrid)" opacity={0.5} />
      {plot && <Polyline points={plot.line} fill="none" stroke={circuit ? color.circuit : color.winding} strokeWidth={3} strokeLinejoin="round" />}
      {plot?.arrow && <Path d="M -4 -4 L 3 0 L -4 4" fill="none" stroke={color.paper} strokeWidth={2}
        transform={`translate(${plot.arrow.x} ${plot.arrow.y}) rotate(${plot.arrow.angle})`} />}
      {plot && [course.entry, course.exit].map((p, i) => {
        if (!p) return null;
        const { x, y } = plot.project(p);
        return <Label key={i} x={x} y={y - 5} fill={color.paper} fontSize={12}>{i === 0 ? 'A' : 'B'}</Label>;
      })}
      {circuit && plot && course.route.length > 0 && <Circle cx={plot.project(course.route[0]).x}
        cy={plot.project(course.route[0]).y} r={4} fill={color.shared} />}
      {vehicle && <Circle cx={vehicle.x} cy={vehicle.y} r={8} fill={color.paper} stroke={color.base} strokeWidth={3} />}
    </Svg>
    <Text style={s.caption}>↑ 북쪽이 위 · {circuit ?? (reverse ? 'B → A' : 'A → B')}</Text>
  </View>;
}
