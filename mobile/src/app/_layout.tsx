import '@/adapters/geofence';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '@/kit';
import { NearbyRuntime } from '@/proximity/NearbyRuntime';
import { getDatabase, StorageError } from '@/storage/database';
import { trackScreen } from '@/telemetry';
import { color, font, space } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts(fonts);
  const [storageWarning, setStorageWarning] = useState('');
  const pathname = usePathname();

  useEffect(() => { trackScreen(pathname); }, [pathname]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    getDatabase().catch((error: unknown) => {
      if (active) {
        setStorageWarning(error instanceof StorageError ? error.message : '기기 저장소를 열 수 없어요.');
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  // A failed font load still opens the app: display text falls back to the system font.
  if (!loaded && !error) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.base } }} />
      <NearbyRuntime />
      {storageWarning && (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.notice}>
          <Text accessibilityRole="alert" style={styles.message}>
            {storageWarning} 코스 카탈로그는 둘러볼 수 있어요.
          </Text>
        </SafeAreaView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: color.topRail },
  message: { color: color.shared, fontSize: font.secondary, padding: space.md },
});
