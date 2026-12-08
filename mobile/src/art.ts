import type { ImageSource } from 'expo-image';

import type { PassLight } from '@/domain/sun/copy';
import { art } from '@/kit';

/**
 * Mountain-pass art for the current light. The sunset plate is the kit's own art; dawn, day and
 * night are app-made variants of the same scene (mobile/assets/art/README.md).
 */
export const passArt: Record<PassLight, ImageSource> = {
  dawn: require('../assets/art/mountain-pass-dawn.webp'),
  day: require('../assets/art/mountain-pass-day.webp'),
  sunset: art.mountainPass,
  night: require('../assets/art/mountain-pass-night.webp'),
};
