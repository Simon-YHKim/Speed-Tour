import { StyleSheet, Text, View } from 'react-native';

import type { LatLon } from '@/domain/sun';
import { sunLine } from '@/domain/sun/copy';
import { useSun } from '@/sun/useSun';
import { color, font, space } from '@/theme';

/** One line about the sun at a place (sunset, golden hour, night). Renders nothing without a place. */
export function SunLine({ at, compact = false }: { at: LatLon | null | undefined; compact?: boolean }) {
  const sun = useSun(at);
  const line = sun && sunLine(sun.state, sun.now);
  if (!line) return null;
  const golden = sun.state.phase === 'eveningGolden' || sun.state.phase === 'morningGolden';
  return (
    <View style={[styles.row, compact && styles.compact]} accessible accessibilityLabel={line}>
      <Text style={[styles.tag, golden && styles.golden]} maxFontSizeMultiplier={1.3}>SUN</Text>
      <Text style={styles.line}>{line}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  compact: { paddingVertical: 0 },
  tag: { fontFamily: font.display, fontSize: 13, letterSpacing: 1, color: color.mutedText },
  golden: { color: color.shared },
  line: { flexShrink: 1, fontSize: font.secondary, fontWeight: '600', color: color.paper },
});
