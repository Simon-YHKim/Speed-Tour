import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { Redirect, router } from 'expo-router';
import { Storage as store } from 'expo-sqlite/kv-store';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';

import app from '../../app.json';
import RootLayout from '@/app/_layout';
import Start from '@/app/index';
import { configureNearby } from '@/adapters/geofence';
import * as database from './database';
import { getActiveSession } from './sessions';

jest.mock('expo-router', () => ({ Redirect: jest.fn(() => null), router: { push: jest.fn(), replace: jest.fn() }, Stack: 'Stack', usePathname: () => '/' }));
jest.mock('./sessions', () => ({ getActiveSession: jest.fn(async () => null) }));
jest.mock('@/adapters/geofence', () => ({ configureNearby: jest.fn() }));
jest.mock('@/adapters/notifications', () => ({ ensureChannel: jest.fn(), channelId: 'nearby' }));
jest.mock('expo-location', () => ({ getForegroundPermissionsAsync: jest.fn(), requestForegroundPermissionsAsync: jest.fn(),
  getBackgroundPermissionsAsync: jest.fn(), requestBackgroundPermissionsAsync: jest.fn(), hasServicesEnabledAsync: jest.fn() }));
jest.mock('expo-notifications', () => ({ getPermissionsAsync: jest.fn(), requestPermissionsAsync: jest.fn(),
  AndroidImportance: { NONE: 0 }, getNotificationChannelAsync: jest.fn(async () => null) }));
jest.mock('@/proximity/NearbyRuntime', () => ({ NearbyRuntime: () => null }));
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: 'SafeAreaView',
  SafeAreaInsetsContext: jest.requireActual<typeof import('react')>('react').createContext(null),
}));
jest.mock('@/kit', () => ({ art: {}, kit: {}, fonts: {} }));

let root: Root;
const denied = { granted: false, canAskAgain: true, status: 'undetermined', expires: 'never' } as const;
const allowed = { ...denied, granted: true, status: 'granted' } as const;
const precise = { ...allowed, android: { accuracy: 'fine' } } as const;
beforeEach(() => {
  root = createRoot();
  jest.clearAllMocks();
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(denied as Location.LocationPermissionResponse);
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue(denied as Location.LocationPermissionResponse);
  jest.mocked(Location.getBackgroundPermissionsAsync).mockResolvedValue(denied as Location.PermissionResponse);
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(denied as Notifications.NotificationPermissionsStatus);
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.restoreAllMocks();
});

function button(label: string) {
  return root.container.queryAll((node) => node.props.accessibilityLabel === label && !!node.props.onClick)[0];
}

it('uses the Speed Tour identity without changing the Android installation or links', async () => {
  expect(app.expo.name).toBe('스피드 투어');
  expect(app.expo.android.package).toBe('com.speedtour.rallyroadbook');
  expect(app.expo.scheme).toBe('rallyroadbook');
  jest.mocked(store.getItemAsync).mockResolvedValue(null);
  await act(async () => root.render(<Start />));
  expect(root.container.queryAll(node => node.props.accessibilityLabel === app.expo.name)).toHaveLength(1);
  for (const label of ['스피드 투어', '와인딩 54곳 · 서킷 60곳', '325개 항목']) {
    expect(root.container.queryAll(node => node.children.includes(label))).toHaveLength(1);
  }
});

it('offers recovery for a returning driver with an active road journal', async () => {
  jest.mocked(store.getItemAsync).mockResolvedValue('1');
  jest.mocked(getActiveSession).mockResolvedValueOnce({ mode: 'road' } as NonNullable<Awaited<ReturnType<typeof getActiveSession>>>);
  await act(async () => root.render(<Start />));
  expect(Redirect).not.toHaveBeenCalled();
  await act(async () => button('주행 기록 복구').props.onClick());
  expect(router.push).toHaveBeenCalledWith('/recovery');
});

it('opens the map after one tap and a foreground refusal, and skips setup on relaunch', async () => {
  const values = new Map<string, string>();
  let finishWrite!: () => void;
  jest.mocked(store.getItemAsync).mockImplementation(async (key) => values.get(key) ?? null);
  jest.mocked(store.setItemAsync).mockImplementation((key, value) => new Promise<void>((resolve) => {
    finishWrite = () => { values.set(key, String(value)); resolve(); };
  }));
  await act(async () => root.render(<Start />));
  expect(store.setItemAsync).not.toHaveBeenCalled();
  await act(async () => button('시작하기').props.onClick());
  expect(Redirect).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
  await act(async () => finishWrite());
  expect(router.replace).toHaveBeenCalledWith('/explore');
  expect(Redirect).not.toHaveBeenCalled();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.requestBackgroundPermissionsAsync).not.toHaveBeenCalled();

  await act(async () => root.unmount());
  root = createRoot();
  jest.mocked(Redirect).mockClear();
  await act(async () => root.render(<Start />));
  expect(button('시작하기')).toBeUndefined();
  expect(jest.mocked(Redirect).mock.lastCall?.[0].href).toBe('/explore');
  expect(store.setItemAsync).toHaveBeenCalledTimes(1);
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
});

it.each([true, false])('sequences optional prompts and opens home when notification approval is %s', async (grant) => {
  jest.mocked(store.getItemAsync).mockResolvedValue(null);
  jest.mocked(store.setItemAsync).mockResolvedValue(undefined);
  const calls: string[] = [];
  jest.mocked(Location.requestForegroundPermissionsAsync).mockImplementation(async () => {
    calls.push('foreground');
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(precise as Location.LocationPermissionResponse);
    return precise as Location.LocationPermissionResponse;
  });
  jest.mocked(Notifications.requestPermissionsAsync).mockImplementation(async () => {
    calls.push('notifications');
    const result = (grant ? allowed : denied) as Notifications.NotificationPermissionsStatus;
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(result);
    return result;
  });
  jest.mocked(Location.requestBackgroundPermissionsAsync).mockImplementation(async () => {
    calls.push('background');
    jest.mocked(Location.getBackgroundPermissionsAsync).mockResolvedValue(allowed as Location.PermissionResponse);
    return allowed as Location.PermissionResponse;
  });
  await act(async () => root.render(<Start />));
  await act(async () => button('근접 알림 켜기').props.onClick());
  await act(async () => button('시작하기').props.onClick());
  expect(calls).toEqual(grant ? ['foreground', 'notifications', 'background'] : ['foreground', 'notifications']);
  expect(configureNearby).toHaveBeenCalledTimes(grant ? 1 : 0);
  expect(router.replace).toHaveBeenCalledWith('/explore');
});

it('uses existing location permission without opening a system dialog', async () => {
  jest.mocked(store.getItemAsync).mockResolvedValue(null);
  jest.mocked(store.setItemAsync).mockResolvedValue(undefined);
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(precise as Location.LocationPermissionResponse);
  await act(async () => root.render(<Start />));
  await act(async () => button('시작하기').props.onClick());
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalledWith('/explore');
});

it('keeps proximity off when the Android settings screen returns without background approval', async () => {
  jest.mocked(store.getItemAsync).mockResolvedValue(null);
  jest.mocked(store.setItemAsync).mockResolvedValue(undefined);
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(precise as Location.LocationPermissionResponse);
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(allowed as Notifications.NotificationPermissionsStatus);
  jest.mocked(Location.requestBackgroundPermissionsAsync).mockResolvedValue(denied as Location.PermissionResponse);
  await act(async () => root.render(<Start />));
  await act(async () => button('근접 알림 켜기').props.onClick());
  await act(async () => button('시작하기').props.onClick());
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.requestBackgroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(configureNearby).not.toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalledWith('/explore');
});

it.each(['read', 'write'])('shows a %s error before allowing catalog-only entry', async (operation) => {
  jest.mocked(store.getItemAsync).mockResolvedValue(null);
  if (operation === 'read') jest.mocked(store.getItemAsync).mockRejectedValueOnce(new Error('unavailable'));
  else jest.mocked(store.setItemAsync).mockRejectedValueOnce(new Error('full'));
  await act(async () => root.render(<Start />));
  if (operation === 'write') await act(async () => button('시작하기').props.onClick());
  expect(Redirect).not.toHaveBeenCalled();
  expect(root.container.queryAll((node) => node.props.accessibilityRole === 'alert')).not.toHaveLength(0);
  await act(async () => button('저장 없이 둘러보기').props.onClick());
  expect(jest.mocked(Redirect).mock.lastCall?.[0].href).toBe('/explore');
});

it('keeps the navigator mounted and shows a warning when the database is unavailable', async () => {
  jest.spyOn(database, 'getDatabase').mockRejectedValue(new Error('cannot open'));
  await act(async () => root.render(<RootLayout />));
  expect(root.container.queryAll((node) => node.type === 'Stack')).toHaveLength(1);
  expect(root.container.queryAll((node) => node.props.accessibilityRole === 'alert')).not.toHaveLength(0);
});
