import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import app from '../../app.json';
import { color, font, space } from '@/theme';

/** Dark page with the kit's top rail (brand lockup + DRIVER CARD). */
export function Screen({ children, winding = false, circuit = false }: { children: ReactNode; winding?: boolean; circuit?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.page, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={[styles.rail, { paddingTop: insets.top + space.md }]}>
        <View accessible accessibilityRole="image" accessibilityLabel={app.expo.name} style={styles.lockup}>
          <Image source={require('../../assets/brand/mark.png')} style={styles.mark} contentFit="contain" accessible={false} />
          <Text style={styles.wordmark}>SPEED TOUR</Text>
        </View>
        <Text style={styles.railRight} accessible={false}>
          {circuit ? 'CIRCUIT' : winding ? 'WINDING' : 'DRIVER CARD'}
        </Text>
      </View>
      {children}
    </View>
  );
}

/** Yellow display heading with a dashed track and a rule underneath, e.g. MODE SELECT. */
export function SectionTitle({ children, winding = false, compact = false, circuit = false }: { children: string; winding?: boolean; circuit?: boolean; compact?: boolean }) {
  return (
    <View style={[styles.section, compact && { marginTop: space.xs, paddingBottom: space.xs }]}>
      <Text style={[styles.sectionText, winding && { color: color.winding }, circuit && { color: color.circuit }]} accessibilityRole="header">
        {children}
      </Text>
      <View style={styles.sectionTrack} />
    </View>
  );
}

/** Small spaced label above a page title, e.g. 주행 모드. */
export function Eyebrow({ children }: { children: string }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function Title({ children }: { children: string }) {
  return (
    <Text style={styles.title} accessibilityRole="header">
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.base },
  rail: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    backgroundColor: color.topRail,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  lockup: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 24 },
  mark: { width: 34, height: 18 },
  wordmark: { fontFamily: font.display, fontSize: 16, letterSpacing: 1, color: color.paper },
  railRight: { fontFamily: font.display, fontSize: 11, letterSpacing: 2, color: color.mutedText },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.xl,
    marginHorizontal: space.lg,
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  sectionText: { fontFamily: font.display, fontSize: 24, color: color.shared },
  sectionTrack: {
    flex: 1,
    height: 0,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: color.line,
  },
  eyebrow: {
    marginTop: space.lg,
    marginHorizontal: space.lg,
    fontSize: 12,
    letterSpacing: 2,
    color: color.mutedText,
  },
  title: {
    marginTop: space.xs,
    marginHorizontal: space.lg,
    fontSize: font.title,
    fontWeight: '800',
    color: color.paper,
  },
});
