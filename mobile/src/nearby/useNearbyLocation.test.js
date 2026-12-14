import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import * as Location from 'expo-location';
import { act, useLayoutEffect } from 'react';
import { createRoot } from 'test-renderer';

import { useNearbyLocation } from './useNearbyLocation';

jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
}));
jest.mock('expo-router', () => ({
  useFocusEffect: effect => jest.requireActual('react').useEffect(effect, [effect]),
}));

let root;
let state;
function Probe({ auto = false }) {
  const location = useNearbyLocation(auto);
  useLayoutEffect(() => { state = location; }, [location]);
  return null;
}

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  root = createRoot();
  await act(async () => root.render(<Probe />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

it('requests permission only on demand and keeps a denied location empty', async () => {
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
  await act(() => state.find());
  expect(state.fix).toBeNull();
  expect(state.lastReceived).toBeNull();
  expect(state.message).toContain('권한이 제한');
  expect(Location.watchPositionAsync).not.toHaveBeenCalled();
});

it('starts the home watch with an existing grant and does not ask for a permission dialog', async () => {
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
  Location.hasServicesEnabledAsync.mockResolvedValue(true);
  const remove = jest.fn();
  Location.watchPositionAsync.mockResolvedValue({ remove });
  await act(async () => root.render(<Probe key="home" auto />));
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.watchPositionAsync).toHaveBeenCalledTimes(1);
  await act(async () => root.render(<Probe key="away" />));
  expect(remove).toHaveBeenCalledTimes(1);
});

it('does not start a watch if a manual center was chosen during the permission dialog', async () => {
  let grant;
  Location.requestForegroundPermissionsAsync.mockImplementation(() => new Promise(resolve => { grant = resolve; }));
  let pending;
  act(() => { pending = state.find(); });
  act(() => state.stop());
  await act(async () => { grant({ granted: true }); await pending; });
  expect(Location.watchPositionAsync).not.toHaveBeenCalled();
});

it('expires a lost signal, retains the GPS sample time and ignores fixes after cancellation', async () => {
  const remove = jest.fn();
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, android: { accuracy: 'coarse' } });
  Location.hasServicesEnabledAsync.mockResolvedValue(true);
  Location.watchPositionAsync.mockResolvedValue({ remove });
  await act(() => state.find());
  const [, receive] = Location.watchPositionAsync.mock.calls[0];
  const sample = { coords: { latitude: 38.2, longitude: 128.4 }, timestamp: Date.now() - 1000 };
  act(() => receive({ ...sample, mocked: true }));
  expect(state.fix).toBeNull();
  act(() => receive(sample));
  expect(state.fix).toEqual({ ...sample, approximate: true });
  act(() => jest.advanceTimersByTime(19_000));
  expect(state.fix).toBeNull();
  expect(state.lastReceived).toBe(sample.timestamp);
  act(() => state.stop());
  expect(remove).toHaveBeenCalledTimes(1);
  act(() => receive({ ...sample, timestamp: Date.now() }));
  expect(state.fix).toBeNull();
});
