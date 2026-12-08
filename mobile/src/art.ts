import type { ImageSource } from 'expo-image';

import type { PassLight } from '@/domain/sun/copy';
import { art } from '@/kit';
import type { VehicleKind } from '@/profile/store';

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

/** Garage-select art per vehicle type, app-made (mobile/assets/art/README.md). */
export const vehicleArt: Record<VehicleKind, ImageSource> = {
  hatchback: require('../assets/art/vehicles/hatchback.webp'),
  sedan: require('../assets/art/vehicles/sedan.webp'),
  coupe: require('../assets/art/vehicles/coupe.webp'),
  wagon: require('../assets/art/vehicles/wagon.webp'),
  suv: require('../assets/art/vehicles/suv.webp'),
  roadster: require('../assets/art/vehicles/roadster.webp'),
  motorcycle: require('../assets/art/vehicles/motorcycle.webp'),
};
