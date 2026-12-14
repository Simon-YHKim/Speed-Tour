import { Image } from 'expo-image';
import { router } from 'expo-router';
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { art } from '@/kit';
import { color, font, minTarget, mosaic, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';
import { SaveToggle } from '@/ui/SaveToggle';

type Props = {
  id: string;
  name: string;
  detail: string;
  circuit?: boolean;
  badges?: readonly string[];
  unavailable?: boolean;
  saved: boolean;
  trip: boolean;
  canSetTrip: boolean;
  disabled: boolean;
  onSave: (id: string, on: boolean) => void;
  onTrip: (id: string | null) => void;
};

export function CatalogCourseRow({
  id, name, detail, circuit = false, badges = [], unavailable = false, saved, trip, canSetTrip, disabled, onSave, onTrip,
}: Props) {
  const tags = trip ? ['이번 목적지', ...badges] : badges;
  const content: ReactNode = <>
    <Text style={styles.name}>{name}</Text>
    <Text style={styles.detail}>{detail}</Text>
    {tags.length > 0 && (
      <View style={styles.badges}>
        {tags.map((tag) => <Text key={tag} style={[styles.badge, tag === '이번 목적지' && styles.tripBadge]}>{tag}</Text>)}
      </View>
    )}
  </>;

  return (
    <View style={[styles.row, trip && styles.tripRow]}>
      {unavailable ? <View style={styles.main}>{content}</View> : (
        <Pressable accessibilityRole="link" accessibilityLabel={[name, detail, ...tags].join(', ')}
          accessibilityState={{ disabled: false }}
          onPress={() => router.push({ pathname: circuit ? '/circuit/[id]' : '/winding/[id]', params: { id } })}
          style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
          <Image source={circuit ? art.pitStraight : mosaic.road} accessible={false} style={styles.preview} contentFit="cover" />
          <View style={styles.summary}>{content}</View>
        </Pressable>
      )}
      {(canSetTrip || trip) && (
        <CatalogOption label={trip ? '목적지 해제' : '이번 목적지로'}
          accessibilityLabel={`${name} ${trip ? '목적지 해제' : '이번 목적지로'}`}
          disabled={disabled} onPress={() => onTrip(trip ? null : id)} />
      )}
      <SaveToggle courseName={name} saved={saved} disabled={disabled} onChange={(on) => onSave(id, on)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: space.sm, padding: space.sm,
    backgroundColor: color.panel, borderColor: color.line, borderWidth: StyleSheet.hairlineWidth },
  tripRow: { borderColor: color.shared },
  preview: { width: 76, height: 76 },
  summary: { flex: 1, gap: space.xs },
  main: { flexDirection: 'row', alignItems: 'center', flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: minTarget, minHeight: minTarget,
    justifyContent: 'center', gap: space.md, paddingVertical: space.xs },
  pressed: { opacity: 0.8 },
  name: { color: color.paper, fontSize: font.body, fontWeight: '700' },
  detail: { color: color.mutedText, fontSize: font.secondary },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  badge: { color: color.shared, fontSize: font.secondary, paddingHorizontal: space.xs,
    borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  tripBadge: { color: color.ink, backgroundColor: color.shared, borderColor: color.shared, fontWeight: '700' },
});
