import { Image } from 'expo-image';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { kit } from '@/kit';
import { describeDistance, projectLocal, type Coordinate } from '@/geo/nearby';
import { color, font, minTarget, space } from '@/theme';
import { findCourse } from '@/winding/catalog';
import { missionKind, placeMarkers, type MissionResult } from './missions';
import { mapLabelWidth, offlineLayers, visibleLabels, type BasemapFeature } from './offlineBasemap';
import { OfflineMapData } from './OfflineMapData';
import { roadPath } from './roadBasemap';

export function MissionMap({ center, active, results, spanKm, onSelect, highlighted, onZoom, zoomIn, zoomOut, height = 335 }: {
  center: Coordinate;
  active: boolean;
  results: readonly MissionResult[];
  spanKm: number;
  highlighted?: string;
  zoomIn?: boolean;
  zoomOut?: boolean;
  onZoom?: (delta: number) => void;
  onSelect?: (results: MissionResult[]) => void;
  height?: number;
}) {
  const pinch = useRef<number | null>(null);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const scale = Math.min(frame.width, frame.height) / spanKm;
  const { lat, lon } = center;
  const query = useMemo(() => ({ center: { lat, lon }, frame, spanKm, scale }), [lat, lon, frame, spanKm, scale]);
  const [loaded, setLoaded] = useState<{ query: typeof query; features: BasemapFeature[] }>();
  const onLoad = useCallback((query: NonNullable<typeof loaded>['query'], features: BasemapFeature[]) => {
    setLoaded({ query, features });
  }, []);
  const previousCenter = loaded && projectLocal(query.center, loaded.query.center);
  const sameViewport = loaded?.query.frame === frame && loaded.query.spanKm === spanKm && previousCenter &&
    Math.hypot(previousCenter.x, previousCenter.y) * scale < 8;
  const features = sameViewport ? loaded.features : undefined;
  const detail = useMemo(() => features?.length ? offlineLayers(features, center, frame, scale) : null,
    [features, center, frame, scale]);
  const path = useMemo(() => scale > 0 && !detail ? roadPath(center, frame, scale) : '', [center, frame, scale, detail]);
  const paths = useMemo(() => results.flatMap(({ venue }) => {
    if (scale <= 0) return [];
    const route = venue.kind === 'winding' ? findCourse(venue.id)?.route : undefined;
    return route?.length ? [{ id: venue.id, d: route.map((point, i) => {
      const { x, y } = projectLocal(center, point);
      return `${i === 0 ? 'M' : 'L'}${(frame.width / 2 + x * scale).toFixed(1)},${(frame.height / 2 - y * scale).toFixed(1)}`;
    }).join('') }] : [];
  }), [center, frame, results, scale]);
  const markers = scale > 0 ? placeMarkers(center, frame, scale, minTarget / 2 + 3, results) : [];
  const obstructions = active ? [...markers, { x: frame.width / 2, y: frame.height / 2 }] : markers;
  const chosenMarker = markers.find(marker => marker.results.some(result => result.venue.id === highlighted));
  const chosenName = chosenMarker?.results.find(result => result.venue.id === highlighted)?.venue.name;
  const controlCorners = [
    { right: space.sm, top: space.sm }, { left: space.sm, top: space.sm },
    { right: space.sm, bottom: space.sm }, { left: space.sm, bottom: space.sm },
  ];
  const zoomPosition = controlCorners.find(corner => !markers.some(m =>
    (corner.left ? m.x : frame.width - m.x) < 84 && (corner.top ? m.y : frame.height - m.y) < 136)) ?? controlCorners[0];
  const labels = detail ? visibleLabels(detail.labels, frame, obstructions) : [];

  return <View style={styles.shell}>
    {scale > 0 && <OfflineMapData query={query} onLoad={onLoad} />}
    <View style={[styles.plot, { height }]}
      onTouchStart={({ nativeEvent: { touches } }) => {
        if (touches.length !== 2) return;
        pinch.current = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
      }}
      onTouchMove={({ nativeEvent: { touches } }) => {
        if (!pinch.current || touches.length !== 2) return;
        const span = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (Math.abs(span - pinch.current) >= 44) {
          onZoom?.(span > pinch.current ? -1 : 1);
          pinch.current = null;
        }
      }}
      onTouchEnd={() => { pinch.current = null; }}
      onLayout={({ nativeEvent: { layout } }) => {
      setFrame(previous => previous.width === layout.width && previous.height === layout.height ? previous
        : { width: layout.width, height: layout.height });
    }}>
      <Svg width="100%" height="100%" pointerEvents="none" accessibilityRole="image"
        accessibilityLabel={detail ? '한국 오프라인 지도 · 도로, 지명, 물, 녹지' : '기기에 저장된 주요 도로 지도'}>
        {!!detail?.paths.green && <Path d={detail.paths.green} fill={styles.green.color} />}
        {!!detail?.paths.water && <Path d={detail.paths.water} fill={styles.water.color} />}
        {!!detail?.paths.stream && <Path d={detail.paths.stream} stroke={styles.stream.color} strokeWidth={1} fill="none" />}
        {!!detail?.paths.local && <Path d={detail.paths.local} stroke={styles.localRoad.color} strokeWidth={0.75} fill="none" />}
        {!!detail?.paths.road && <Path d={detail.paths.road} stroke={styles.majorRoad.color} strokeWidth={1.15} fill="none" />}
        {!!path && <Path d={path} stroke={color.mutedText} strokeOpacity={0.56} strokeWidth={1.2} fill="none"
          strokeLinecap="round" strokeLinejoin="round" />}
        {paths.map(({ id, d }) => <Path key={id} d={d} stroke={id === highlighted ? color.shared : color.paper}
          strokeWidth={id === highlighted ? 4 : 2.25} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
        {scale > 0 && active && <>
          <Circle cx={frame.width / 2} cy={frame.height / 2} r={11} stroke={color.paper} strokeOpacity={0.45} fill={color.base} />
          <Circle cx={frame.width / 2} cy={frame.height / 2} r={4.5} fill={color.paper} />
        </>}
      </Svg>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {labels.map(({ name, x, y }, index) => {
          const width = mapLabelWidth(name);
          return <Text key={index} accessible={false} allowFontScaling={false} numberOfLines={1}
            style={[styles.mapLabel, { left: x - width / 2, top: y - 8, width }]}>{name}</Text>;
        })}
      </View>
      {markers.map(({ x, y, angle, results: group }) => {
        const [{ venue, km, bearing }] = group;
        const chosen = group.some(row => row.venue.id === highlighted);
        const accent = chosen ? color.shared : color.paper;
        const heading = group.length === 1 ? `${venue.name}, ${missionKind[venue.kind]}, ${describeDistance(km, bearing, true)}`
          : `${describeDistance(km, bearing, true)} 방향 주변 장소 ${group.length}곳`;
        return <Pressable key={venue.id} accessibilityRole="button" accessibilityLabel={heading} accessibilityState={{ selected: chosen }} onPress={() => onSelect?.(group)}
          style={[styles.hit, { left: x - minTarget / 2, top: y - minTarget / 2 }]}>
          <View style={[styles.marker, { borderColor: accent, backgroundColor: chosen ? color.shared : color.base }]}>
            {angle === null
              ? <Image source={kit[venue.kind]} style={{ width: 18, height: 18 }} tintColor={chosen ? color.ink : accent}
                contentFit="contain" accessible={false} />
              : <Svg width={16} height={16} accessible={false} style={{ transform: [{ rotate: `${angle}deg` }] }}>
                <Path d="M8 1 L14 14 L8 11 L2 14 Z" fill={chosen ? color.ink : accent} />
              </Svg>}
            {group.length > 1 && <Text accessible={false} style={[styles.quantity, { color: chosen ? color.ink : accent }]}>{group.length}</Text>}
          </View>
          {angle !== null && group.length === 1 && <Text accessible={false} style={styles.distance}>{km < 1 ? '<1' : Math.round(km)} km</Text>}
        </Pressable>;
      })}
      {chosenMarker && chosenName && chosenMarker.angle === null && <View pointerEvents="none"
        style={[styles.tag, { left: Math.max(2, Math.min(frame.width - 132, chosenMarker.x - 65)),
          top: chosenMarker.y > 68 ? chosenMarker.y - 55 : chosenMarker.y + 20 }]}>
        <Text accessible={false} style={styles.tagLabel} numberOfLines={1}>{chosenName}</Text>
      </View>}
      {onZoom && <View style={[styles.zoom, zoomPosition]}>
        <Pressable accessibilityRole="button" accessibilityLabel="확대" accessibilityState={{ disabled: !zoomIn }}
          style={styles.zoomButton} disabled={!zoomIn} onPress={() => onZoom(-1)}>
          <Text style={[styles.sign, !zoomIn && styles.dim]}>＋</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="축소" accessibilityState={{ disabled: !zoomOut }}
          style={styles.zoomButton} disabled={!zoomOut} onPress={() => onZoom(1)}>
          <Text style={[styles.sign, !zoomOut && styles.dim]}>−</Text>
        </Pressable>
      </View>}
    </View>
    <View style={styles.footer}>
      <Text style={styles.caption}>{onZoom ? `↑ 북쪽 · 지도 축척 ${spanKm} km` : '↑ 북쪽 · 코스 간략도'}</Text>
      <Text style={styles.caption}>{detail ? '© OpenStreetMap contributors' : 'Natural Earth'}</Text>
    </View>
    {scale > 0 && !path && !detail && <Text style={styles.footerNote}>이 범위에 표시할 주요 도로 자료가 없어요.</Text>}
  </View>;
}

const styles = StyleSheet.create({
  shell: { backgroundColor: color.panel, borderColor: color.line, borderBottomWidth: 1 },
  zoom: { position: 'absolute', gap: space.xs },
  zoomButton: { width: minTarget, height: minTarget, backgroundColor: color.base, alignItems: 'center',
    justifyContent: 'center', borderColor: color.line, borderWidth: 1 },
  sign: { color: color.paper, fontSize: 23, fontWeight: '700' },
  dim: { color: color.disabled },
  plot: { overflow: 'hidden', width: '100%', backgroundColor: '#152632' },
  green: { color: '#233E43' },
  water: { color: '#264D68' },
  stream: { color: '#417087' },
  localRoad: { color: '#5C6871' },
  majorRoad: { color: '#7C939F' },
  mapLabel: { position: 'absolute', color: color.paper, fontSize: 11, lineHeight: 16, fontWeight: '600',
    textAlign: 'center', textShadowColor: color.ink, textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  hit: { position: 'absolute', width: minTarget, height: minTarget, alignItems: 'center', justifyContent: 'center' },
  marker: { height: 40, minWidth: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 2, paddingHorizontal: 4, backgroundColor: color.base, borderWidth: 1 },
  tag: { position: 'absolute', width: 130, alignItems: 'center' },
  tagLabel: { color: color.ink, fontWeight: '800', fontSize: 13, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: color.shared },
  quantity: { fontWeight: '800', fontSize: 12 },
  distance: { color: color.paper, backgroundColor: color.base, fontSize: 10, paddingHorizontal: 2 },
  footer: { paddingVertical: space.xs, paddingHorizontal: space.sm, flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  caption: { color: color.mutedText, fontSize: 12, flexShrink: 1 },
  footerNote: { color: color.mutedText, fontSize: font.secondary, padding: space.sm },
});
