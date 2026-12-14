import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { kit } from '@/kit';
import { color, font, minTarget } from '@/theme';

import { barHeight, barTabFor, barTabs, type BarTab } from './barRoutes';

/**
 * The bar itself. The root layout decides when it shows. A tab goes back to its top screen: the tab group
 * sits at the bottom of the root stack, so `dismissTo` closes what is above it. The driver card is a stack
 * screen of its own and opens on top.
 */
export function BottomBar({ pathname, bottomInset }: { pathname: string; bottomInset: number }) {
  const current = barTabFor(pathname);
  return <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: bottomInset }]}>
    {barTabs.map(tab => {
      const selected = tab.id === current;
      const tint = selected ? color.shared : color.mutedText;
      return <Pressable key={tab.id} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected }}
        style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        onPress={() => {
          if (pathname === tab.href) return;
          if (tab.id === 'profile') router.navigate(tab.href);
          else router.dismissTo(tab.href);
        }}>
        <View style={[styles.mark, selected && styles.markOn]} />
        <TabIcon id={tab.id} tint={tint} />
        <Text style={[styles.label, { color: tint }]} maxFontSizeMultiplier={1.3}>{tab.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const icons = { map: kit.map, records: kit.journal, settings: kit.settings } as const;

function TabIcon({ id, tint }: { id: BarTab; tint: string }) {
  if (id !== 'profile') {
    return <Image source={icons[id]} style={styles.icon} tintColor={tint} contentFit="contain" accessible={false} />;
  }
  // The kit has no person icon; this one uses the same 2 px line as the kit icons.
  return <Svg width={24} height={24} viewBox="0 0 24 24" accessible={false}>
    <Circle cx={12} cy={8} r={4} stroke={tint} strokeWidth={2} fill="none" />
    <Path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" stroke={tint} strokeWidth={2} fill="none" strokeLinecap="round" />
  </Svg>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.topRail, borderTopWidth: 1, borderTopColor: color.line },
  item: { flex: 1, minHeight: Math.max(minTarget, barHeight - 1), alignItems: 'center', justifyContent: 'center', gap: 2 },
  pressed: { opacity: 0.7 },
  mark: { position: 'absolute', top: 0, height: 2, width: 56 },
  markOn: { backgroundColor: color.shared },
  icon: { width: 24, height: 24 },
  label: { fontSize: font.secondary, fontWeight: '700' },
});
