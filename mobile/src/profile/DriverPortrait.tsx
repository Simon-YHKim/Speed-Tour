import { Image } from 'expo-image';
import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { parseAvatarSpec, type AvatarSpec } from '@/avatar';
import { AvatarPreview } from '@/avatar/AvatarPreview';
import { color } from '@/theme';

import { currentPortrait, photoUri, subscribePortrait, type Portrait } from './portrait';

/** The stored portrait, kept in step with saves elsewhere. `undefined` while it is being read. */
export function usePortrait() {
  return useSyncExternalStore(subscribePortrait, currentPortrait, currentPortrait);
}

/** What a portrait shows, for screen readers. */
export function portraitLabel(portrait: Portrait | null | undefined) {
  if (portrait?.kind === 'photo') return '사진';
  if (portrait?.kind === 'avatar' && parseAvatarSpec(portrait.spec)) return '아바타';
  return '없음';
}

/**
 * The driver card portrait: a photo, an avatar, or an empty frame. Decorative; the caller labels it.
 * `crop` shows only the head of an avatar, for small places such as the bottom bar.
 */
export function DriverPortrait({ portrait, size, crop = false, tint = color.mutedText }: {
  portrait: Portrait | null | undefined; size: number; crop?: boolean; tint?: string;
}) {
  const frame = { width: size, height: size };
  if (portrait?.kind === 'photo') {
    return <Image source={{ uri: photoUri(portrait.jpegBase64) }} style={[frame, styles.photo]} contentFit="cover" accessible={false} />;
  }
  const spec: AvatarSpec | null = portrait?.kind === 'avatar' ? parseAvatarSpec(portrait.spec) : null;
  if (spec) return <View style={[frame, styles.avatar]}><AvatarPreview spec={spec} size={size} crop={crop} /></View>;
  const glyph = <Svg width={size <= 32 ? size : size * 0.5} height={size <= 32 ? size : size * 0.5} viewBox="0 0 24 24"
    accessible={false}>
    <Circle cx={12} cy={8} r={4} stroke={tint} strokeWidth={2} fill="none" />
    <Path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" stroke={tint} strokeWidth={2} fill="none" strokeLinecap="round" />
  </Svg>;
  return size <= 32 ? glyph : <View style={[frame, styles.empty]}>{glyph}</View>;
}

const styles = StyleSheet.create({
  photo: { backgroundColor: color.panel },
  avatar: { backgroundColor: color.panel, overflow: 'hidden' },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1,
    borderColor: color.line, borderStyle: 'dashed' },
});
