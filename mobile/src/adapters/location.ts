import * as Location from 'expo-location';
import { AppState } from 'react-native';
import { normalizeLocation, type Observation } from '@/domain/drive';
export type { Observation } from '@/domain/drive';

export const tickNow = () => Math.round(performance.now());

export async function gpsStatus() {
  const [permission, enabled] = await Promise.all([
    Location.getForegroundPermissionsAsync(), Location.hasServicesEnabledAsync(),
  ]);
  return { granted: permission.granted, enabled };
}

export const foreground = () => AppState.currentState == null || AppState.currentState === 'active';
export const onForegroundChange = (fn: (active: boolean) => void) =>
  AppState.addEventListener('change', state => fn(state === 'active'));

export function watchDrive(receive: (sample: Observation) => void, lost: () => void) {
  return Location.watchPositionAsync({
    accuracy: Location.Accuracy.High, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: false,
  }, sample => receive(normalizeLocation(sample)), lost);
}
