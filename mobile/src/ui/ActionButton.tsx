import { Pressable, StyleSheet, Text } from 'react-native';

import { color, font, minTarget, space } from '@/theme';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'winding' | 'circuit';
  /** Forward chevron; off for 돌아가기 and other non-forward actions. */
  forward?: boolean;
};

export function ActionButton({ label, onPress, disabled, variant = 'primary', forward = true }: Props) {
  const primary = variant !== 'secondary';
  const ink = primary ? color.ink : color.paper;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.hit, primary ? styles.primary : styles.secondary,
        pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
      {forward && <Text style={[styles.chevron, { color: ink }]} accessible={false}>›</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { flexGrow: 1, flexShrink: 1, minHeight: minTarget, minWidth: minTarget,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.58 },
  primary: { backgroundColor: color.shared, minHeight: 56 },
  secondary: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  label: { flexShrink: 1, textAlign: 'center', fontSize: font.body, fontWeight: '700' },
  chevron: { fontSize: 22, marginTop: -2 },
});
