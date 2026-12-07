import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { sunState, type LatLon, type SunState } from '@/domain/sun';

/** Sun state for a place, refreshed every minute while the screen is focused. */
export function useSun(at: LatLon | null | undefined) {
  const lat = at?.lat;
  const lon = at?.lon;
  const [value, setValue] = useState<{ state: SunState; now: number } | null>(null);

  useFocusEffect(useCallback(() => {
    if (lat === undefined || lon === undefined) {
      setValue(null);
      return;
    }
    const refresh = () => {
      const now = Date.now();
      setValue({ state: sunState({ lat, lon }, now), now });
    };
    refresh();
    const timer = setInterval(refresh, 60_000);
    const sub = AppState.addEventListener('change', s => { if (s === 'active') refresh(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [lat, lon]));

  return value;
}
