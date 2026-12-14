// Board state kept on this device only: the city last opened and authors the driver chose to hide.
import * as Location from 'expo-location';

import type { Coordinate } from '@/geo/nearby';

import { cityByKey, inKorea, roundPoint } from './course';

const cityKey = 'board.city.v1';
const hiddenKey = 'board.hiddenAuthors.v1';
const maxHidden = 200;

function getStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Load inside the operation so a missing native module reaches the UI error path.
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
}

export async function readLastCity() {
  const key = await getStore().getItemAsync(cityKey).catch(() => null);
  return key && cityByKey.has(key) ? key : null;
}

export const saveLastCity = (key: string) => getStore().setItemAsync(cityKey, key).catch(() => undefined);

export async function readHiddenAuthors(): Promise<string[]> {
  try {
    const value = JSON.parse(await getStore().getItemAsync(hiddenKey) ?? '[]');
    return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string').slice(-maxHidden) : [];
  } catch {
    return [];
  }
}

export async function hideAuthor(authorKey: string) {
  const list = (await readHiddenAuthors()).filter(key => key !== authorKey);
  await getStore().setItemAsync(hiddenKey, JSON.stringify([...list, authorKey].slice(-maxHidden)));
}

export const clearHiddenAuthors = () => getStore().removeItemAsync(hiddenKey);

export type HereResult = { point: Coordinate } | { problem: 'permission' | 'moving' | 'inaccurate' | 'unavailable' };
/** 10 km/h: walking pace and GPS drift pass, a rolling car does not. */
const stoppedMps = 2.8;
const usableAccuracyM = 50;

/** The current position as a course point, only when the car is stopped and the fix is good enough to place on a road. */
export async function currentStopPoint(): Promise<HereResult> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted || permission.android?.accuracy === 'coarse' || permission.ios?.accuracy === 'reduced') {
    return { problem: 'permission' };
  }
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null);
  if (!position || position.mocked) return { problem: 'unavailable' };
  const { latitude: lat, longitude: lon, speed, accuracy } = position.coords;
  if (speed !== null && speed > stoppedMps) return { problem: 'moving' };
  if (accuracy === null || accuracy > usableAccuracyM) return { problem: 'inaccurate' };
  const point = roundPoint({ lat, lon });
  return inKorea(point) ? { point } : { problem: 'unavailable' };
}
