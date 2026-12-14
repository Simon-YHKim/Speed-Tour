import { useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HudMap } from '@/features/drive/HudMap';
import type { Coordinate } from '@/geo/nearby';
import { color, font, minTarget, space } from '@/theme';
import { point, type Track } from './run';
import { trackName } from './summary';

export type Phase = 'off' | 'initial' | 'waiting' | 'running' | 'gap' | 'restart' | 'pit';
const labels = {
  off: ['랩 계측 안 함', '세션 경과만 기록합니다.'],
  initial: ['신호 대기', '위치 수신 후 첫 정방향 통과를 기다려요.'],
  waiting: ['첫 계측선 통과 대기', '정방향 통과 뒤 계측을 시작해요.'],
  running: ['임시 랩 계측 중', '개인 최고 기록 비교에서 제외'],
  gap: ['신호 공백 · 현재 랩 제외', '이전 랩에 이어 붙이지 않아요.'],
  restart: ['새 랩 대기', '다음 정방향 통과부터 계측해요.'],
  pit: ['피트 레인 · 계측 중단', '새 랩은 다음 정방향 통과부터 시작해요.'],
};

type Props = {
  track: Track; phase: Phase; elapsed: string; speed: number | null; position: Coordinate | null;
  lap?: string; ordinal?: number; previous?: string; failed?: boolean;
  onAction: () => void; moving?: boolean; demoControls?: ReactNode;
};

/** Read-only instruments. Practice supplies its own controls and never receives a session. */
export function TrackDisplay({ track, phase, elapsed, speed, position, lap, ordinal, previous,
  failed, onAction, moving, demoControls }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width > height;
  const short = wide && (height - insets.top - insets.bottom < 330 || fontScale > 1.2);
  const demo = !!demoControls;
  const label = trackName(track.venueId, track.id);
  const course = useMemo(() => ({ name: label, route: track.coords.map(point), entry: null, exit: null }), [label, track]);
  const lost = demo ? phase === 'gap' : !position;
  const [status, hint] = labels[phase];
  const timed = phase !== 'off';
  return <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom,
    paddingLeft: insets.left, paddingRight: insets.right }]}>
    <View style={styles.header}>
      <View style={styles.fill}>
        <Text style={styles.name} maxFontSizeMultiplier={1.3} numberOfLines={1}>{label}</Text>
        <Text style={[styles.muted, demo && styles.gold]} maxFontSizeMultiplier={1.3}>
          {demo ? '체험 · 가상 데이터' : timed ? '임시 계측 세션' : '세션 기록'}
        </Text>
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.muted, !lost && styles.gold]} maxFontSizeMultiplier={1.3}>
        {lost ? 'GPS 신호 없음' : demo ? '가상 GPS' : '■ GPS'}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={demo ? '체험 닫기' : '피트 · 세션 관리'}
        disabled={moving} accessibilityState={{ disabled: !!moving }} onPress={onAction} style={styles.action}>
        <Text style={[styles.button, moving && styles.muted]} maxFontSizeMultiplier={1.3}>{demo ? '닫기' : '피트'}</Text>
      </Pressable>
    </View>
    <View style={[styles.main, wide && styles.row, short && styles.compact]}>
      <View style={[styles.panel, styles.primary, wide && styles.widePrimary, short && styles.compact]}>
        <Text style={styles.muted} maxFontSizeMultiplier={1.25}>{ordinal ? '현재 랩 · LAP ' + ordinal : '현재 랩'}</Text>
        <Text style={[styles.timer, { fontSize: wide && !short ? 64 : 56 }]}
          maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit>{lap ?? '—'}</Text>
        <Text style={styles.status} maxFontSizeMultiplier={1.3} accessibilityLiveRegion="polite">{status}</Text>
        <Text style={styles.muted} maxFontSizeMultiplier={1.25}>{previous ? '직전 참고 · ' + previous : hint}</Text>
      </View>
      <View style={[styles.right, wide && styles.wideRight]}>
        <View style={styles.fill}>
          <HudMap course={course} position={lost ? null : position} circuit={track.direction} reverse={false}
            height="100%" muted={lost} />
        </View>
        <View style={styles.metrics}>
          <View style={[styles.panel, styles.metric, wide && styles.inline, short && styles.tight]}>
            <Text style={styles.muted} maxFontSizeMultiplier={1.3}>세션 경과</Text>
            <Text style={styles.elapsed} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit numberOfLines={1}>{elapsed}</Text>
          </View>
          <View style={[styles.panel, styles.metric, wide && styles.inline, short && styles.tight]}>
            <Text style={styles.muted} maxFontSizeMultiplier={1.3}>GPS 속도</Text>
            <Text style={styles.speed} maxFontSizeMultiplier={1.1} adjustsFontSizeToFit numberOfLines={1}>
              {speed ?? '—'}<Text style={styles.units}> km/h</Text>
            </Text>
          </View>
        </View>
      </View>
    </View>
    {demoControls ?? <View style={[styles.footer, wide && styles.inline]}>
      <Text style={styles.gold} maxFontSizeMultiplier={1.3} accessibilityLiveRegion="polite">
        {failed ? '저장 실패 · 자동 재시도 중' : timed ? '임시 계측 · 개인 최고 비교 제외' : '세션 경과만 기록'}
      </Text>
      <Text style={styles.muted} maxFontSizeMultiplier={1.3}>피트 정차 후 조작</Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.base },
  fill: { flex: 1 },
  row: { flexDirection: 'row' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md,
    minHeight: 56, borderBottomWidth: 1, borderColor: color.line },
  name: { color: color.paper, fontSize: 18, fontWeight: '800' },
  muted: { color: color.mutedText, fontSize: font.secondary },
  gold: { color: color.shared, fontSize: font.secondary },
  action: { minHeight: minTarget, minWidth: 68, borderWidth: 1, borderColor: color.line,
    alignItems: 'center', justifyContent: 'center' },
  button: { color: color.paper, fontSize: font.body, fontWeight: '700' },
  main: { flex: 1, gap: 10, paddingHorizontal: space.md, paddingTop: space.md },
  panel: { borderColor: color.line, borderWidth: 1, backgroundColor: color.panel },
  primary: { padding: space.lg, gap: space.xs, minHeight: 188, justifyContent: 'center' },
  widePrimary: { flex: 4, minHeight: 0 },
  right: { flex: 1, gap: space.sm },
  wideRight: { flex: 6 },
  compact: { paddingTop: space.xs, paddingBottom: space.xs },
  timer: { fontFamily: font.display, color: color.paper, includeFontPadding: false },
  status: { color: color.shared, fontSize: font.body, fontWeight: '700' },
  metrics: { flexDirection: 'row', gap: space.sm },
  metric: { flex: 1, justifyContent: 'space-between', paddingHorizontal: space.md, paddingVertical: space.sm },
  inline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tight: { paddingVertical: 0, paddingHorizontal: space.sm },
  elapsed: { flexShrink: 1, fontSize: 36, color: color.paper, fontFamily: font.display, includeFontPadding: false },
  speed: { flexShrink: 1, fontSize: 56, color: color.paper, fontFamily: font.display, includeFontPadding: false },
  units: { fontSize: font.secondary, fontFamily: 'sans-serif' },
  footer: { padding: space.md, gap: space.xs },
});
