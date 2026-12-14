import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, space } from '@/theme';
import { Screen } from '@/ui/Screen';

export function CircuitPage({ title, section, onBack, footer, children }: {
  title: string; section: string; onBack?: () => void; footer: ReactNode; children: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  return <Screen title={title} onBack={onBack}>
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.section}>{section}</Text>
      {children}
    </ScrollView>
    <View style={[styles.footer, { paddingBottom: Math.max(bottom, space.md), flexDirection: width > height ? 'row' : 'column' }]}>
      {footer}
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.md },
  section: { fontFamily: font.display, fontSize: 20, color: color.paper },
  footer: { gap: space.md, padding: space.md, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.topRail },
});
