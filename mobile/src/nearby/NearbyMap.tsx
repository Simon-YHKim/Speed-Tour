import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Polyline, Rect } from 'react-native-svg';

import { bearingDegrees, type Coordinate, describeDistance, haversineKm, type NearbyResult, projectLocal } from '@/geo/nearby';
import { kit } from '@/kit';
import { color, minTarget, space } from '@/theme';

type Props = {
  center: Coordinate | null;
  gps: boolean;
  heading: number | null;
  results: NearbyResult[];
  selected: string | null;
  onSelect: (id: string) => void;
};

function fitMap(center: Coordinate, results: NearbyResult[], width: number, height: number) {
  let left = 0, right = 0, top = 0, bottom = 0;
  for (const { course } of results) {
    for (const point of [...course.route, course.entry, course.exit]) {
      if (!point) continue;
      const { x, y } = projectLocal(center, point);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);
    }
  }
  // Keep the full hit box above each pin tip, and half a vehicle below its center.
  const headroom = minTarget;
  const footroom = minTarget / 2;
  const scale = Math.min((width - minTarget - 8) / Math.max(1, right - left),
    (height - headroom - footroom) / Math.max(1, top - bottom));
  return (point: Coordinate) => {
    const { x, y } = projectLocal(center, point);
    return {
      x: width / 2 + (x - (right + left) / 2) * scale,
      y: (height + headroom - footroom) / 2 - (y - (top + bottom) / 2) * scale,
    };
  };
}

export function NearbyMap({ center, gps, heading, results, selected, onSelect }: Props) {
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const pixel = center && frame.width > 0 ? fitMap(center, results, frame.width, frame.height) : null;
  const origin = center && pixel ? pixel(center) : null;
  const lines = pixel ? results.map(({ course }) => ({ id: course.id, points: course.route.map(p => {
    const { x, y } = pixel(p);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ') })) : [];
  const selectedLine = lines.find(line => line.id === selected);
  const selectedName = results.find(({ course }) => course.id === selected)?.course.name;
  return (
    <View style={styles.map}>
      <View style={styles.plot} onLayout={({ nativeEvent: { layout } }) => {
        setFrame({ width: layout.width, height: layout.height });
      }}>
        <Svg width="100%" height="100%" accessible accessibilityRole="image"
          accessibilityLabel={selectedName ? `주변 지도, 선택한 코스 ${selectedName}` : '주변 지도'} pointerEvents="none">
          <Defs>
            <Pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <Path d="M 20 0 H 0 V 20" fill="none" stroke={color.line} strokeWidth={1} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#grid)" opacity={0.6} />
          {lines.filter(line => line !== selectedLine).map(({ id, points }) => (
            <Polyline key={id} points={points} fill="none" stroke={color.shared}
              strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {selectedLine && <>
            <Polyline points={selectedLine.points} fill="none" stroke={color.base}
              strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" />
            <Polyline points={selectedLine.points} fill="none" stroke={color.winding}
              strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" />
          </>}
          {origin && !gps && (
            <Circle cx={origin.x} cy={origin.y} r={7} stroke={color.paper} strokeWidth={2} fill={color.panel} />
          )}
        </Svg>
        {center && pixel && results.map(({ course }) => (['entry', 'exit'] as const).map(kind => {
          const point = course[kind];
          if (!point) return null;
          const { x, y } = pixel(point);
          const distance = describeDistance(haversineKm(center, point), bearingDegrees(center, point), true);
          return (
            <Pressable key={course.id + kind} accessibilityRole="button"
              accessibilityLabel={`${course.name} ${kind === 'entry' ? '진입점' : '진출점'}, ${distance}`}
              onPress={() => onSelect(course.id)}
              style={[styles.pinHit, { left: x - minTarget / 2, top: y - 40 - (minTarget - 42) / 2 }]}>
              <Image source={kit[kind === 'entry' ? 'pin-entry' : 'pin-exit']} accessible={false} style={styles.pin} />
            </Pressable>
          );
        }))}
        {origin && gps && (
          <View pointerEvents="none" style={[styles.vehicle, { left: origin.x - 20, top: origin.y - 24 }]}>
            <Image source={kit['vehicle-winding']} accessible={false}
              style={[styles.vehicleImage, { transform: [{ rotate: `${heading != null && heading >= 0 ? heading : 0}deg` }] }]} />
          </View>
        )}
        {!center && (
          <View style={styles.empty} pointerEvents="none">
            <Text style={styles.emptyTitle}>어디에서 찾을까요?</Text>
            <Text style={styles.caption}>현재 위치를 사용하거나 지역을 선택하세요.</Text>
          </View>
        )}
      </View>
      <View style={styles.mapKey}>
        <Text style={styles.caption}>↑ 북쪽이 위</Text>
        <Text style={styles.credit}>© OpenStreetMap contributors</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { overflow: 'hidden', borderWidth: 1, borderColor: color.line, borderLeftWidth: 3,
    borderLeftColor: color.shared, backgroundColor: color.panel },
  plot: { width: '100%', aspectRatio: 2.2, minHeight: 160 },
  pinHit: { position: 'absolute', width: minTarget, height: minTarget, justifyContent: 'center', alignItems: 'center' },
  // manifest.json: pin anchors (16,40), vehicle anchor (20,24), in kit dp.
  pin: { width: 32, height: 42 },
  vehicle: { position: 'absolute' },
  vehicleImage: { width: 40, height: 48 },
  empty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.md, gap: space.xs },
  emptyTitle: { color: color.paper, fontSize: 18, fontWeight: '700' },
  mapKey: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.xs },
  caption: { color: color.mutedText, fontSize: 13 },
  credit: { color: color.mutedText, fontSize: 10 },
});
