import { DeviceMotion } from 'expo-sensors';
import { Platform } from 'react-native';
import type { Frame } from '@/codriver/motion';

/** Android only. A missing sensor must never prevent the location watch. */
export function watchMotion(receive: (frame: Frame) => void) {
  let stopped = false;
  let native: { remove(): void } | undefined;
  if (Platform.OS === 'android') {
    void DeviceMotion.isAvailableAsync().then(available => {
      if (!available || stopped) return;
      DeviceMotion.setUpdateInterval(50);
      native = DeviceMotion.addListener(frame => { if (!stopped) receive(frame); });
    }).catch(() => { /* GPS-only fallback */ });
  }
  return {
    remove() {
      stopped = true;
      native?.remove();
      native = undefined;
    },
  };
}
