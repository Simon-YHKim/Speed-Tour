import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

const FRESH_MS = 20_000;
type NearbyFix = Location.LocationObject & { approximate: boolean };

/** Only the button starts a foreground watch. A manual choice or navigation cancels pending work too. */
export function useNearbyLocation() {
  const [fix, setFix] = useState<NearbyFix | null>(null);
  const [lastReceived, setLastReceived] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const generation = useRef(0);
  const watch = useRef<Location.LocationSubscription | null>(null);
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stop = useCallback(() => {
    generation.current++;
    watch.current?.remove();
    watch.current = null;
    clearTimeout(expiry.current);
    setFix(null);
    setMessage('');
  }, []);

  useFocusEffect(useCallback(() => {
    // Foreground timers may have been suspended while the app was backgrounded.
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') setFix(null);
    });
    return () => {
      listener.remove();
      stop();
    };
  }, [stop]));

  async function find() {
    stop();
    const request = generation.current;
    const active = () => request === generation.current;
    setMessage('위치 권한 확인 중');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!active()) return;
      if (!permission.granted) {
        setMessage(permission.canAskAgain ? '위치 권한이 필요해요. 지역을 선택할 수 있어요.' : '위치 권한이 제한됐어요. 지역을 선택하거나 기기 설정에서 허용하세요.');
        return;
      }
      if (permission.android?.accuracy === 'none' || permission.ios?.scope === 'none') {
        setMessage('위치 사용이 제한됐어요. 지역을 선택할 수 있어요.');
        return;
      }
      const enabled = await Location.hasServicesEnabledAsync();
      if (!active()) return;
      if (!enabled) {
        setMessage('기기 위치가 꺼져 있어요. 지역을 선택할 수 있어요.');
        return;
      }
      setMessage('');
      const approximate = permission.android?.accuracy === 'coarse' || permission.ios?.accuracy === 'reduced';
      let latest = 0;
      const subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 0, mayShowUserSettingsDialog: false },
        sample => {
          if (!active() || AppState.currentState === 'background') return;
          const { latitude, longitude } = sample.coords;
          const age = Date.now() - sample.timestamp;
          if (sample.timestamp < latest) return;
          if (sample.mocked || !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
              !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
              !Number.isFinite(age) || age < 0 || age >= FRESH_MS) {
            setFix(null);
            return;
          }
          latest = sample.timestamp;
          setFix({ ...sample, approximate });
          setLastReceived(sample.timestamp);
          setMessage('');
          clearTimeout(expiry.current);
          expiry.current = setTimeout(() => { if (active()) setFix(null); }, FRESH_MS - age);
        },
        () => {
          if (active()) {
            setFix(null);
            setMessage('위치를 수신할 수 없어요. 지역을 선택할 수 있어요.');
          }
        },
      );
      if (active()) watch.current = subscription;
      else subscription.remove();
    } catch {
      if (active()) {
        setFix(null);
        setMessage('위치를 확인할 수 없어요. 지역을 선택할 수 있어요.');
      }
    }
  }
  return { fix, lastReceived, message, find, stop };
}
