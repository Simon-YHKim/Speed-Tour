import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { HudMap } from '@/features/drive/HudMap';
import { color, font, space } from '@/theme';
import { useHideBottomBar } from '@/ui/barRoutes';
import { ActionButton } from '@/ui/ActionButton';
import { Fact, s } from '@/winding/WindingPage';
import { CircuitPage } from './CircuitPage';
import { point, type Track } from './run';
import { trackName } from './summary';
import { inje } from './timing';
import { TrackDisplay, type Phase } from './TrackDisplay';

type Scene = {
  name: string; phase: Phase; elapsed: string; speed: number | null; lap?: string; location?: number[];
};

// Static examples for the simulator only. No sensor, recorder or database is involved.
export function Practice({ track, close }: { track: Track; close: () => void }) {
  useHideBottomBar();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const [index, setIndex] = useState(0);
  const layout = inje.gatesByLayout[track.id as keyof typeof inje.gatesByLayout];
  const scenes: Scene[] = [
    { name: '계측선 대기', phase: 'waiting', elapsed: '00:34', speed: 42, location: track.coords.at(-2) },
    { name: '첫 통과', phase: 'running', elapsed: '00:38', speed: 46, lap: '0:00.3', location: inje.centerLonLat },
    { name: '신호 공백', phase: 'gap', elapsed: '01:16', speed: null },
    { name: '수신 복귀', phase: 'restart', elapsed: '01:40', speed: 48, location: layout.completeness[1].lonLat },
    { name: '새 랩 시작', phase: 'running', elapsed: '03:12', speed: 49, lap: '0:00.2', location: inje.centerLonLat },
    { name: '레이아웃 확인', phase: 'running', elapsed: '04:15', speed: 51, lap: '1:03.2', location: layout.layoutIdentity.lonLat },
    { name: '피트 진입', phase: 'pit', elapsed: '06:24', speed: 0 },
  ];
  const label = trackName(track.venueId, track.id);
  const scene = scenes[index];
  if (!scene) return <CircuitPage title="주행 결과" section="DEMO / FINISH" onBack={close} footer={<>
    <ActionButton label="브리핑으로 돌아가기" onPress={close} forward={false} />
    <ActionButton label="다시 체험" variant="secondary" onPress={() => setIndex(0)} />
  </>}>
    <Text style={styles.badge}>✓ 가상 결과 · 기록 저장 안 함</Text>
    <Text style={s.title}>모의 체험을 마쳤어요</Text>
    <Text style={s.caption}>{label}</Text>
    <HudMap course={{ name: label, route: track.coords.map(point), entry: null, exit: null }}
      position={null} circuit={track.direction} height={150} reverse={false} />
    <Fact label="가상 세션 경과" value={scenes[scenes.length - 1].elapsed} />
    <View style={s.panel}>
      <Text style={s.name}>실제 기록으로 저장하지 않아요</Text>
      <Text style={s.caption}>가상 데이터로 첫 계측선 통과와 신호 공백, 피트 진입을 살펴봤어요.</Text>
    </View>
  </CircuitPage>;

  return <TrackDisplay track={track} phase={scene.phase} elapsed={scene.elapsed} speed={scene.speed} lap={scene.lap}
    position={scene.location ? point(scene.location) : null} onAction={close} demoControls={
      <View style={[styles.controls, wide && styles.wide]}>
        <Text style={[styles.scene, wide && styles.fill]} maxFontSizeMultiplier={1.3}>체험 {index + 1} / {scenes.length} · {scene.name}</Text>
        <View style={[styles.buttons, wide && styles.fill]}>
          <ActionButton label="이전" disabled={!index} variant="secondary" forward={false} onPress={() => setIndex(index - 1)} />
          <ActionButton label={index === scenes.length - 1 ? '체험 마치기' : '다음 장면'}
            forward={false} onPress={() => setIndex(index + 1)} />
        </View>
      </View>
    } />;
}

const styles = StyleSheet.create({
  badge: { color: color.shared, fontSize: font.secondary, fontWeight: '700' },
  controls: { marginTop: space.sm, paddingHorizontal: space.md, paddingVertical: space.xs,
    gap: space.xs, borderTopWidth: 1, borderColor: color.line },
  wide: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
  scene: { fontSize: font.secondary, color: color.paper },
  buttons: { flexDirection: 'row', gap: space.sm },
});
