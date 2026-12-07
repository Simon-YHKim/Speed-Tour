import { Pressable, StyleSheet, Text } from 'react-native';

import { color, font, minTarget, space } from '@/theme';

type Props = {
  label: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  selected?: boolean;
  expanded?: boolean;
  disabled?: boolean;
};

export function CatalogOption({ label, onPress, accessibilityLabel = label, selected, expanded, disabled = false }: Props) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, expanded, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}>
      <Text style={[styles.label, disabled && styles.disabledText, selected && styles.selectedText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  option: { minWidth: minTarget, minHeight: minTarget, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: space.sm, paddingVertical: space.xs, backgroundColor: color.panel,
    borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  selected: { backgroundColor: color.shared, borderColor: color.shared },
  pressed: { opacity: 0.8 },
  label: { color: color.paper, fontWeight: '600', fontSize: font.secondary, textAlign: 'center' },
  disabledText: { color: color.mutedText },
  selectedText: { color: color.ink },
});
