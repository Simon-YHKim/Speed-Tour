import { Image, type ImageSource } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { kit } from '@/kit';
import { color, font, space } from '@/theme';

type Props = {
  mode: 'circuit' | 'winding';
  title: string;
  tag: string;
  subtitle: string;
  image: ImageSource;
  onPress: () => void;
  /** When set the card stays visible at the same size but cannot be opened. */
  unavailable?: string;
};

/** G03 mode panel: art, category stripe and plate, Korean name, and the category icon. */
export function ModeCard({ mode, title, tag, subtitle, image, onPress, unavailable }: Props) {
  const accent = color[mode];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${unavailable ?? subtitle}`}
      accessibilityState={{ disabled: !!unavailable }}
      disabled={!!unavailable}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { borderLeftColor: accent }, pressed && styles.pressed]}
    >
      <Image
        source={image}
        style={[StyleSheet.absoluteFill, unavailable ? styles.dim : null]}
        contentFit="cover"
        accessible={false}
      />
      <View style={styles.shade} />
      <View style={[styles.iconBox, { borderColor: accent }]}>
        <Image source={kit[mode]} style={styles.icon} accessible={false} />
      </View>
      <View style={styles.text}>
        <View style={[styles.plate, { backgroundColor: unavailable ? color.disabled : accent }]}>
          <Text style={styles.plateText} maxFontSizeMultiplier={1.2}>{tag}</Text>
        </View>
        {/* The art card has a fixed shape: cap the 36 dp title so 200% text stays inside it. */}
        <Text style={styles.title} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        <Text style={styles.subtitle} maxFontSizeMultiplier={1.6}>{unavailable ?? `${subtitle}  ↗`}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minHeight: 200,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    borderLeftWidth: 5,
    backgroundColor: color.panel,
  },
  pressed: { opacity: 0.85 },
  dim: { opacity: 0.35 },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '55%',
    backgroundColor: color.ink,
    opacity: 0.55,
  },
  iconBox: {
    position: 'absolute',
    top: space.md,
    right: space.md,
    padding: space.xs,
    borderWidth: 1,
    backgroundColor: color.ink,
  },
  icon: { width: 28, height: 28 },
  text: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg },
  plate: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    transform: [{ skewX: '-12deg' }],
  },
  plateText: { fontFamily: font.display, fontSize: 13, letterSpacing: 1, color: color.ink },
  title: { marginTop: space.xs, fontSize: 36, fontWeight: '800', color: color.paper },
  subtitle: { marginTop: space.xs, fontSize: font.secondary, fontWeight: '600', color: color.paper },
});
