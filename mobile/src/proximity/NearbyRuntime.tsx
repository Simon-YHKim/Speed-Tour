import { router, useRootNavigationState } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { startNearbyLifecycle } from '@/adapters/geofence';
import { currentBanner, listenForTaps, setBanner, subscribeBanner } from '@/adapters/notifications';
import { getWindingCourse } from '@/data/winding';
import { withSubject } from '@/format/particle';
import { color, minTarget, space } from '@/theme';

function open(id: string | null) {
  if (id) router.push({ pathname: '/venue/[id]', params: { id, source: 'nearby' } });
  else router.replace('/nearby');
}
export function NearbyRuntime() {
  const ready = !!useRootNavigationState()?.key;
  const banner = useSyncExternalStore(subscribeBanner, currentBanner, () => null);
  const { top } = useSafeAreaInsets();
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return;
    const stop = startNearbyLifecycle();
    const unsubscribe = listenForTaps(open);
    return () => { unsubscribe(); stop(); };
  }, [ready]);
  useEffect(() => {
    if (!banner) return;
    const dismiss = () => { if (currentBanner() === banner) setBanner(null); };
    const timer = setTimeout(dismiss, 8000);
    const state = AppState.addEventListener('change', value => { if (value !== 'active') dismiss(); });
    return () => { clearTimeout(timer); state.remove(); };
  }, [banner]);
  if (!banner) return null;
  return <View style={[s.banner, { top: top + space.sm }]} accessibilityLiveRegion="polite">
    <Pressable accessibilityRole="button" style={s.open} onPress={() => { setBanner(null); open(banner.venueId); }}>
      <Text style={s.text}>{withSubject(getWindingCourse(banner.venueId)?.name ?? '코스')} 근처에 있어요 ›</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="배너 닫기" style={s.close} onPress={() => setBanner(null)}>
      <Text style={s.text}>닫기</Text>
    </Pressable>
  </View>;
}
const s = StyleSheet.create({
  banner: { position: 'absolute', left: space.md, right: space.md, flexDirection: 'row', backgroundColor: color.panel,
    borderLeftWidth: 3, borderColor: color.shared, elevation: 6 },
  open: { flex: 1, justifyContent: 'center', minHeight: minTarget, padding: space.md },
  close: { justifyContent: 'center', minWidth: minTarget, padding: space.sm },
  text: { color: color.paper, fontWeight: '700' },
});
