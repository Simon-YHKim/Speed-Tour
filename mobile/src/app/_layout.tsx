import '@/adapters/geofence';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Keyboard, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { fonts } from '@/kit';
import { NearbyRuntime } from '@/proximity/NearbyRuntime';
import { getDatabase, StorageError } from '@/storage/database';
import { trackScreen } from '@/telemetry';
import { color, font, space } from '@/theme';
import { BottomBar } from '@/ui/BottomBar';
import { barHeight, barHiddenOn, ScreenFrameContext, useBarHiddenByScreen } from '@/ui/barRoutes';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts(fonts);
  const [storageWarning, setStorageWarning] = useState('');
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardShown();
  const covered = useBarHiddenByScreen();
  const showBar = !barHiddenOn(pathname) && !keyboard && !covered;
  // The bar takes the device's bottom inset, so the screens above it do not pad for it again.
  const screenInsets = useMemo(() => showBar ? { ...insets, bottom: 0 } : insets, [showBar, insets]);
  const frame = useMemo(() => ({ device: insets, bar: showBar ? barHeight + insets.bottom : 0 }), [showBar, insets]);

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
    <View style={styles.root}>
      <StatusBar style="light" />
      <ScreenFrameContext.Provider value={frame}>
        <SafeAreaInsetsContext.Provider value={screenInsets}>
          <View style={styles.screens}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.base } }} />
          </View>
        </SafeAreaInsetsContext.Provider>
      </ScreenFrameContext.Provider>
      <NearbyRuntime />
      {storageWarning && (
        <View style={[styles.notice, { paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: showBar ? 0 : insets.bottom }]}>
          <Text accessibilityRole="alert" style={styles.message}>
            {storageWarning} 코스 카탈로그는 둘러볼 수 있어요.
          </Text>
        </View>
      )}
      {showBar && <BottomBar pathname={pathname} bottomInset={insets.bottom} />}
    </View>
  );
}

// The bar steps aside for the keyboard instead of riding on top of it.
function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.base },
  screens: { flex: 1 },
  notice: { backgroundColor: color.topRail },
  message: { color: color.shared, fontSize: font.secondary, padding: space.md },
});
