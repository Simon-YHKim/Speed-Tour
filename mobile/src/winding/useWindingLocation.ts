import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

// Match the freshness window used by G04. Recheck at the start tap as timers may be delayed.
export const FRESH_MS = 20_000;
export function isFreshFix(fix: Location.LocationObject | null, now = Date.now()) {
  if (!fix || fix.mocked) return false;
  const { latitude, longitude } = fix.coords;
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 &&
    fix.timestamp <= now && now - fix.timestamp < FRESH_MS;
}

/** Listen only on the focused, foreground screen. A permission prompt needs an explicit W01 tap. */
export function useWindingLocation(onSample?: (fix: Location.LocationObject | null) => void) {
  const [fix, setFix] = useState<Location.LocationObject | null>(null);
  const latestFix = useRef<Location.LocationObject | null>(null);
  const [message, setMessage] = useState('');
  const refresh = useRef<(() => Promise<void>) | null>(null);
  const requesting = useRef(false);

  useFocusEffect(useCallback(() => {
    let generation = 0;
    let watch: Location.LocationSubscription | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const update = (sample: Location.LocationObject | null) => {
      latestFix.current = sample;
      onSample?.(sample);
      setFix(sample);
    };
    function stop() {
      generation++;
      watch?.remove();
      watch = undefined;
      clearTimeout(expiry);
      update(null);
    }
    async function observe() {
      stop();
      const run = generation;
      const active = () => run === generation;
      let latest = -Infinity;
      function receive(sample: Location.LocationObject) {
        if (!active() || sample.timestamp < latest) return;
        if (!isFreshFix(sample)) {
          update(null);
          return;
        }
        latest = sample.timestamp;
        update(sample);
        setMessage('');
        clearTimeout(expiry);
        expiry = setTimeout(() => { if (active()) update(null); }, sample.timestamp + FRESH_MS - Date.now());
      }
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!active()) return;
        if (!permission.granted) {
          setMessage(permission.canAskAgain ? '현재 위치로 근처 코스를 찾을 수 있어요.' : '기기 설정에서 위치 권한을 허용하세요.');
          return;
        }
        const enabled = await Location.hasServicesEnabledAsync();
        if (!active()) return;
        if (!enabled) {
          setMessage('기기 위치가 꺼져 있어요.');
          return;
        }
        setMessage('');
        const cached = await Location.getLastKnownPositionAsync({ maxAge: FRESH_MS }).catch(() => null);
        if (!active()) return;
        if (cached) receive(cached);
        const subscription = await Location.watchPositionAsync({
          accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 0, mayShowUserSettingsDialog: false,
        }, receive, () => { if (active()) update(null); });
        if (active()) watch = subscription;
        else subscription.remove();
      } catch {
        if (active()) {
          update(null);
          setMessage('위치를 수신할 수 없어요.');
        }
      }
    }
    refresh.current = observe;
    if (AppState.currentState === 'active' || AppState.currentState == null) void observe();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void observe();
      else stop();
    });
    return () => { refresh.current = null; listener.remove(); stop(); };
  }, [onSample]));

  async function requestLocation() {
    if (requesting.current) return;
    requesting.current = true;
    try {
      await Location.requestForegroundPermissionsAsync();
      if (AppState.currentState === 'active' || AppState.currentState == null) await refresh.current?.();
    } catch {
      setMessage('위치 권한을 확인할 수 없어요.');
    } finally {
      requesting.current = false;
    }
  }
  return { fix, message, requestLocation, latest: latestFix };
}
