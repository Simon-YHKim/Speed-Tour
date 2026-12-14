import { Tabs } from 'expo-router';

import { color } from '@/theme';

/**
 * The four top screens. Their buttons live in the app-wide bar (ui/BottomBar: 미니맵 · 프로필 · 기록 · 설정),
 * so this group draws none. 저장 opens from the map.
 */
export default function TabLayout() {
  return (
    <Tabs tabBar={() => null} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.base } }}>
      <Tabs.Screen name="explore" options={{ title: '미니맵' }} />
      <Tabs.Screen name="saved" options={{ title: '저장' }} />
      <Tabs.Screen name="records" options={{ title: '기록' }} />
      <Tabs.Screen name="settings" options={{ title: '설정' }} />
    </Tabs>
  );
}
