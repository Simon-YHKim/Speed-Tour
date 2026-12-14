import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, minTarget, space } from '@/theme';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'winding' | 'circuit';
  /** Forward chevron; off for 돌아가기 and other non-forward actions. */
  forward?: boolean;
};

/**
 * Kit action button: a filled yellow plate (primary) or an outlined panel (secondary), with the
 * cut top-left corner and offset lower edge of hud/button-*.svg drawn natively so it can stretch.
 */
export function ActionButton({ label, onPress, disabled, variant = 'primary', forward = true }: Props) {
  const primary = variant !== 'secondary';
  const ink = primary ? color.ink : color.paper;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <View style={[styles.lip, primary ? styles.lipPrimary : styles.lipSecondary]} />
      <View style={[styles.plate, primary ? styles.platePrimary : styles.plateSecondary,
        variant === 'winding' && { backgroundColor: color.winding },
        variant === 'circuit' && { backgroundColor: color.circuit }]}>
        <Text style={[styles.label, { color: ink }]}>{label}</Text>
        {forward && (
          <Text style={[styles.chevron, { color: ink }]} accessible={false}>
            ›
          </Text>
        )}
      </View>
      <View style={styles.cut} />
    </Pressable>
  );
}

const CUT = 8;
const LIP = 3;

const styles = StyleSheet.create({
  hit: { flex: 1, minHeight: minTarget + LIP, paddingRight: LIP, paddingBottom: LIP },
  pressed: { transform: [{ translateX: 1 }, { translateY: 1 }] },
  disabled: { opacity: 0.5 },
  lip: { position: 'absolute', left: LIP, top: LIP, right: 0, bottom: 0 },
  lipPrimary: { backgroundColor: color.disabled },
  lipSecondary: { backgroundColor: color.topRail },
  plate: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  platePrimary: { backgroundColor: color.shared },
  plateSecondary: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  // Shrink and wrap instead of pushing the chevron out at large text sizes.
  label: { flexShrink: 1, textAlign: 'center', fontSize: font.body, fontWeight: '700' },
  chevron: { fontSize: 20, fontWeight: '700', marginTop: -2 },
  // Triangle in the page colour over the top-left corner.
  cut: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    borderTopWidth: CUT,
    borderRightWidth: CUT,
    borderTopColor: color.base,
    borderRightColor: 'transparent',
  },
});
