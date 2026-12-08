import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import type { Coordinate } from './nearby';

const MAX_AGE_MS = 10 * 60_000;

async function readLastPosition(): Promise<Coordinate | null> {
  const permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted || permission.android?.accuracy === 'none' || permission.ios?.scope === 'none') return null;
  // An old cached fix would show a far-away pass as 'nearby': accept only a recent one with services on.
  if (!await Location.hasServicesEnabledAsync()) return null;
  const position = await Location.getLastKnownPositionAsync({ maxAge: MAX_AGE_MS });
  if (!position || position.mocked) return null;
  const { latitude: lat, longitude: lon } = position.coords;
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

export function useLastKnownPosition() {
  const [position, setPosition] = useState<Coordinate | null>(null);

  useFocusEffect(useCallback(() => {
    let request = 0;
    function refresh() {
      const current = ++request;
      void readLastPosition().catch(() => null).then((value) => {
        if (current === request) setPosition(value);
      });
    }

    refresh();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
      else {
        request++;
        setPosition(null);
      }
    });
    return () => { request++; listener.remove(); setPosition(null); };
  }, []));

  return position;
}
