import { Image } from 'expo-image';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { kit, type KitAssetId } from '@/kit';
import { color, font } from '@/theme';

/** Common bottom tabs per engineering/behavior.md §1: 탐색 / 저장 / 기록 / 설정. Hidden on the drive HUD. */
export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.shared,
        tabBarInactiveTintColor: color.paper,
        tabBarStyle: { backgroundColor: color.topRail, borderTopColor: color.line },
        tabBarLabelStyle: { fontSize: font.secondary, fontWeight: '700' },
        sceneStyle: { backgroundColor: color.base },
      }}
    >
      <Tabs.Screen name="explore" options={{ title: '탐색', tabBarIcon: icon('map') }} />
      <Tabs.Screen name="saved" options={{ title: '저장', tabBarIcon: icon('saved') }} />
      <Tabs.Screen name="records" options={{ title: '기록', tabBarIcon: icon('journal') }} />
      <Tabs.Screen name="settings" options={{ title: '설정', tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}

// Kit icons are two-tone; in the tab bar they take the single tint of the tab state.
function icon(id: KitAssetId) {
  return function TabIcon({ color: tint }: { color: ColorValue }) {
    return (
      <Image
        source={kit[id]}
        style={{ width: 24, height: 24 }}
        tintColor={typeof tint === 'string' ? tint : undefined}
        accessible={false}
      />
    );
  };
}
