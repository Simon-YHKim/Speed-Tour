import { Image } from 'expo-image';
import { Pressable, StyleSheet } from 'react-native';

import { kit } from '@/kit';
import { color, minTarget } from '@/theme';

type Props = {
  courseName: string;
  saved: boolean;
  disabled?: boolean;
  onChange: (saved: boolean) => void;
};

export function SaveToggle({ courseName, saved, disabled = false, onChange }: Props) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={`${courseName} 저장`}
      accessibilityState={{ checked: saved, disabled }} disabled={disabled} onPress={() => onChange(!saved)}
      style={({ pressed }) => [styles.button, saved && styles.saved, pressed && styles.pressed]}>
      <Image source={kit.saved} accessible={false} style={styles.icon}
        tintColor={saved ? color.ink : disabled ? color.mutedText : color.paper} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minWidth: minTarget, minHeight: minTarget, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: color.line, backgroundColor: color.topRail },
  saved: { backgroundColor: color.shared, borderColor: color.shared },
  icon: { width: 20, height: 20 },
  pressed: { opacity: 0.8 },
});
