import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import app from '../../app.json';
import { color, font, space } from '@/theme';

type Props = {
  children: ReactNode;
  title?: string;
  onBack?: () => void;
  winding?: boolean;
  circuit?: boolean;
};

export function Screen({ children, title, onBack, winding = false, circuit = false }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.page, { paddingLeft: insets.left, paddingRight: insets.right, paddingTop: insets.top }]}>
      <View style={styles.rail}>
        {onBack && <Pressable style={styles.back} onPress={onBack} accessibilityRole="button" accessibilityLabel="뒤로 가기">
          <Text style={styles.arrow}>‹</Text>
        </Pressable>}
        {title ? <Text accessibilityRole="header" style={styles.heading}>{title}</Text> : (
          <View accessible accessibilityRole="image" accessibilityLabel={app.expo.name} style={styles.lockup}>
            <Image source={require('../../assets/brand/mark.png')} style={styles.mark} contentFit="contain" accessible={false} />
            <Text style={styles.wordmark}>SPEED TOUR</Text>
          </View>
        )}
        {(winding || circuit) && <Text style={styles.railRight}>{circuit ? 'CIRCUIT' : 'WINDING'}</Text>}
      </View>
      {children}
    </View>
  );
}

export function SectionTitle({ children, winding = false, compact = false, circuit = false }: { children: string; winding?: boolean; circuit?: boolean; compact?: boolean }) {
  return (
    <View style={[styles.section, compact && { marginTop: space.xs, paddingBottom: space.xs }]}>
      <Text style={[styles.sectionText, winding && { color: color.winding }, circuit && { color: color.circuit }]} accessibilityRole="header">
        {children}
      </Text>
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
    minHeight: 56,
    backgroundColor: color.base,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  back: { width: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', marginLeft: -space.lg },
  arrow: { color: color.paper, fontSize: 32 },
  heading: { color: color.paper, flex: 1, fontSize: 18, fontWeight: '700', paddingVertical: space.sm },
  lockup: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 24 },
  mark: { width: 34, height: 18 },
  wordmark: { fontFamily: font.display, fontSize: 16, letterSpacing: 1, color: color.paper },
  railRight: { fontFamily: font.display, fontSize: 16, letterSpacing: 2, color: color.mutedText },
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
  sectionText: { fontFamily: font.display, fontSize: 21, color: color.paper },
  eyebrow: {
    marginTop: space.lg,
    marginHorizontal: space.lg,
    fontSize: font.secondary,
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
