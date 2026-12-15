import * as Location from 'expo-location';

import { currentStopPoint } from './local';

jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const fix = (speed: number | null, accuracy = 8) => ({
  timestamp: Date.now(), mocked: false,
  coords: { latitude: 38.21, longitude: 128.47, speed, accuracy, altitude: null, altitudeAccuracy: null, heading: null },
});

beforeEach(() => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(
    { granted: true, canAskAgain: true, android: { accuracy: 'fine' } } as never);
});

it('adds a stopped fix without asking Android to turn on Google location accuracy', async () => {
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue(fix(0) as never);
  await expect(currentStopPoint()).resolves.toEqual({ point: expect.objectContaining({ lat: expect.any(Number) }) });
  // Every other position request in the app passes false: declining that system dialog failed the request.
  expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith(expect.objectContaining({ mayShowUserSettingsDialog: false }));
});

it('refuses a moving or loose fix', async () => {
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce(fix(12) as never);
  await expect(currentStopPoint()).resolves.toEqual({ problem: 'moving' });
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce(fix(0, 120) as never);
  await expect(currentStopPoint()).resolves.toEqual({ problem: 'inaccurate' });
});
