import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

/**
 * Whether this screen is still the one in front. Read it after an await, before moving to another screen: by then
 * the driver may have left through the bottom bar, and `router.back()` would close a screen they did not mean to.
 */
export function useStillFocused() {
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));
  return focused;
}
