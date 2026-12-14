import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { projectLocal, type Coordinate } from '@/geo/nearby';
import { mapLabelWidth, offlineLayers, visibleLabels, type BasemapFeature } from '@/nearby/offlineBasemap';
import { OfflineMapData } from '@/nearby/OfflineMapData';
import { roadPath } from '@/nearby/roadBasemap';
import { color, space } from '@/theme';

/**
 * Map widths the board offers, widest first. 2 km shows single bends; local roads appear from 18 km. 400 km holds
 * the longest course the board accepts (300 km) with its margin.
 */
export const boardSpans = [400, 100, 38, 16, 8, 4, 2] as const;
/** The width a new course or a single point opens at. */
export const pointSpan = 8;
const tapSlop = 8;
const pinchStep = 44;

type Frame = { width: number; height: number };

/** Screen offset from the frame center back to a coordinate, the inverse of the map's local projection. */
export function unproject(center: Coordinate, dx: number, dy: number, scale: number): Coordinate {
  const degree = projectLocal(center, { lat: center.lat + 1, lon: center.lon + 1 });
  return { lat: center.lat - dy / scale / degree.y, lon: center.lon + dx / scale / degree.x };
}

/** The view that shows every point with some margin, for opening a saved course. */
export function fitView(points: readonly Coordinate[]): { center: Coordinate; span: number } | null {
  if (points.length < 2) return null;
  const lats = points.map(p => p.lat), lons = points.map(p => p.lon);
  const center = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lon: (Math.min(...lons) + Math.max(...lons)) / 2 };
  const corner = projectLocal(center, { lat: Math.max(...lats), lon: Math.max(...lons) });
  const needKm = 2.4 * Math.max(Math.abs(corner.x), Math.abs(corner.y));
  const span = [...boardSpans].reverse().find(s => s >= needKm) ?? boardSpans[0];
  return { center, span };
}

/**
 * The offline Korea map with a course on it. Drag to move, pinch to zoom; when `onAdd` is given a tap adds
 * a point there. The parent owns the view (center, span) so its buttons and this map stay in step.
 */
export function CourseCanvas({ points, center, spanKm, onMove, onZoom, onAdd, height = 360 }: {
  points: readonly Coordinate[];
  center: Coordinate;
  spanKm: number;
  onMove: (center: Coordinate) => void;
  onZoom?: (delta: 1 | -1) => void;
  onAdd?: (point: Coordinate) => void;
  height?: number;
}) {
  const [frame, setFrame] = useState<Frame>({ width: 0, height: 0 });
  const [drag, setDrag] = useState({ dx: 0, dy: 0 });
  const scale = frame.width > 0 ? Math.min(frame.width, frame.height) / spanKm : 0;
  const { lat, lon } = center;
  const query = useMemo(() => ({ center: { lat, lon }, frame, spanKm, scale }), [lat, lon, frame, spanKm, scale]);
  const [loaded, setLoaded] = useState<{ query: typeof query; features: BasemapFeature[] }>();
  const onLoad = useCallback((q: typeof query, features: BasemapFeature[]) => setLoaded({ query: q, features }), []);
  const features = loaded?.query === query ? loaded.features : undefined;

  // Everything the map draws is memoized, so a drag only moves this layer instead of redrawing it.
  const layer = useMemo(() => {
    if (scale <= 0) return null;
    const detail = features?.length ? offlineLayers(features, query.center, frame, scale) : null;
    const roads = detail ? '' : roadPath(query.center, frame, scale);
    const xy = (p: Coordinate) => {
      const { x, y } = projectLocal(query.center, p);
      return { x: frame.width / 2 + x * scale, y: frame.height / 2 - y * scale };
    };
    const screen = points.map(xy);
    const route = screen.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
    const labels = detail ? visibleLabels(detail.labels, frame, screen) : [];
    return <>
      <Svg width={frame.width} height={frame.height} accessible={false}>
        {!!detail?.paths.green && <Path d={detail.paths.green} fill={palette.green} />}
        {!!detail?.paths.water && <Path d={detail.paths.water} fill={palette.water} />}
        {!!detail?.paths.stream && <Path d={detail.paths.stream} stroke={palette.stream} strokeWidth={1} fill="none" />}
        {!!detail?.paths.local && <Path d={detail.paths.local} stroke={palette.local} strokeWidth={0.9} fill="none" />}
        {!!detail?.paths.road && <Path d={detail.paths.road} stroke={palette.road} strokeWidth={1.3} fill="none" />}
        {!!roads && <Path d={roads} stroke={color.mutedText} strokeOpacity={0.56} strokeWidth={1.2} fill="none" />}
        {screen.length > 1 && <Path d={route} stroke={color.shared} strokeWidth={4} fill="none"
          strokeLinecap="round" strokeLinejoin="round" />}
        {screen.map(({ x, y }, i) => <Circle key={i} cx={x} cy={y} r={i === 0 || i === screen.length - 1 ? 7 : 4}
          fill={i === 0 ? color.shared : color.base} stroke={color.shared} strokeWidth={2} />)}
      </Svg>
      {labels.map(({ name, x, y }, index) => <Text key={index} accessible={false} allowFontScaling={false} numberOfLines={1}
        style={[styles.mapLabel, { left: x - mapLabelWidth(name) / 2, top: y - 8, width: mapLabelWidth(name) }]}>{name}</Text>)}
    </>;
  }, [features, query.center, frame, scale, points]);

  // A drag moves the drawn layer only; the view commits when the finger lifts. Two fingers zoom in steps.
  const gesture = useRef<{ x: number; y: number; pinch: number | null } | null>(null);
  const spread = (touches: readonly { pageX: number; pageY: number }[]) =>
    Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
  const handlers = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: ({ nativeEvent }: GestureResponderEvent) => {
      gesture.current = { x: nativeEvent.pageX, y: nativeEvent.pageY, pinch: null };
    },
    onResponderMove: ({ nativeEvent }: GestureResponderEvent) => {
      const start = gesture.current;
      if (!start) return;
      if (nativeEvent.touches.length === 2) {
        const span = spread(nativeEvent.touches);
        if (start.pinch === null) start.pinch = span;
        else if (Math.abs(span - start.pinch) >= pinchStep) {
          onZoom?.(span > start.pinch ? 1 : -1);
          start.pinch = span;
        }
        setDrag({ dx: 0, dy: 0 });
      } else if (start.pinch === null) {
        setDrag({ dx: nativeEvent.pageX - start.x, dy: nativeEvent.pageY - start.y });
      }
    },
    onResponderRelease: ({ nativeEvent }: GestureResponderEvent) => {
      const start = gesture.current;
      gesture.current = null;
      setDrag({ dx: 0, dy: 0 });
      if (!start || start.pinch !== null || scale <= 0) return;
      const dx = nativeEvent.pageX - start.x, dy = nativeEvent.pageY - start.y;
      if (Math.abs(dx) < tapSlop && Math.abs(dy) < tapSlop) {
        onAdd?.(unproject(center, nativeEvent.locationX - frame.width / 2, nativeEvent.locationY - frame.height / 2, scale));
      } else {
        onMove(unproject(center, -dx, -dy, scale));
      }
    },
    onResponderTerminate: () => { gesture.current = null; setDrag({ dx: 0, dy: 0 }); },
  };

  return <View style={styles.shell}>
    {scale > 0 && <OfflineMapData query={query} onLoad={onLoad} />}
    <View style={[styles.plot, { height }]} {...handlers}
      onLayout={({ nativeEvent: { layout } }) => setFrame(previous =>
        previous.width === layout.width && previous.height === layout.height ? previous : { width: layout.width, height: layout.height })}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateX: drag.dx }, { translateY: drag.dy }] }]}>
        {layer}
      </View>
      {onAdd && <View pointerEvents="none" style={[styles.cross, { left: frame.width / 2 - 12, top: frame.height / 2 - 12 }]}>
        <View style={styles.crossH} /><View style={styles.crossV} />
      </View>}
    </View>
    <View style={styles.footer}>
      <Text style={styles.caption}>↑ 북쪽 · 지도 폭 {spanKm} km</Text>
      <Text style={styles.caption}>{features?.length ? '© OpenStreetMap contributors' : 'Natural Earth'}</Text>
    </View>
  </View>;
}

const palette = { green: '#233E43', water: '#264D68', stream: '#417087', local: '#5C6871', road: '#7C939F' };

const styles = StyleSheet.create({
  shell: { backgroundColor: color.panel, borderColor: color.line, borderWidth: 1 },
  plot: { overflow: 'hidden', width: '100%', backgroundColor: '#152632' },
  mapLabel: { position: 'absolute', color: color.paper, fontSize: 11, lineHeight: 16, fontWeight: '600',
    textAlign: 'center', textShadowColor: color.ink, textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  cross: { position: 'absolute', width: 24, height: 24 },
  crossH: { position: 'absolute', left: 0, right: 0, top: 11, height: 2, backgroundColor: color.paper, opacity: 0.8 },
  crossV: { position: 'absolute', top: 0, bottom: 0, left: 11, width: 2, backgroundColor: color.paper, opacity: 0.8 },
  footer: { paddingVertical: space.xs, paddingHorizontal: space.sm, flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  caption: { color: color.mutedText, fontSize: 11 },
});
