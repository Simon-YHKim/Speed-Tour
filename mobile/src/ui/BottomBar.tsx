import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { kit } from '@/kit';
import { DriverPortrait, usePortrait } from '@/profile/DriverPortrait';
import { color, font, minTarget } from '@/theme';

import { barHeight, barTabFor, barTabs, type BarTab } from './barRoutes';

/**
 * Go to a bar tab. The tab group sits at the bottom of the root stack, so every screen above it closes first;
 * then the tab group switches tab. The driver card is a stack screen of its own: it opens fresh on top of the
 * tab group, so there is only ever one, and it reads the saved profile again.
 * (`dismissTo` does not switch tabs: the tab group ignores the POP_TO it sends.)
 */
export function openBarTab(tab: { id: BarTab; href: string }) {
  if (router.canDismiss()) router.dismissAll();
  if (tab.id === 'profile') router.push('/profile');
  else router.navigate(tab.href as '/explore' | '/records' | '/settings');
}

/** The bar itself. The root layout decides when it shows. */
export function BottomBar({ pathname, bottomInset }: { pathname: string; bottomInset: number }) {
  const current = barTabFor(pathname);
  return <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: bottomInset }]}>
    {barTabs.map(tab => {
      const selected = tab.id === current;
      const tint = selected ? color.shared : color.mutedText;
      return <Pressable key={tab.id} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected }}
        style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        onPress={() => { if (pathname !== tab.href) openBarTab(tab); }}>
        <View style={[styles.mark, selected && styles.markOn]} />
        <TabIcon id={tab.id} tint={tint} />
        <Text style={[styles.label, { color: tint }]} maxFontSizeMultiplier={1.3}>{tab.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const icons = { map: kit.map, records: kit.journal, settings: kit.settings } as const;

function TabIcon({ id, tint }: { id: BarTab; tint: string }) {
  if (id === 'profile') return <ProfileIcon tint={tint} />;
  return <Image source={icons[id]} style={styles.icon} tintColor={tint} contentFit="contain" accessible={false} />;
}

// The driver's own portrait when there is one; the kit has no person icon, so the empty state draws one
// in the kit's 2 px line.
function ProfileIcon({ tint }: { tint: string }) {
  const portrait = usePortrait();
  if (!portrait) return <DriverPortrait portrait={null} size={24} tint={tint} />;
  return <View style={[styles.face, { borderColor: tint }]}><DriverPortrait portrait={portrait} size={22} crop /></View>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.topRail, borderTopWidth: 1, borderTopColor: color.line },
  item: { flex: 1, minHeight: Math.max(minTarget, barHeight - 1), alignItems: 'center', justifyContent: 'center', gap: 2 },
  pressed: { opacity: 0.7 },
  mark: { position: 'absolute', top: 0, height: 2, width: 56 },
  markOn: { backgroundColor: color.shared },
  icon: { width: 24, height: 24 },
  face: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, overflow: 'hidden', alignItems: 'center',
    justifyContent: 'center' },
  label: { fontSize: font.secondary, fontWeight: '700' },
});
