import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { Redirect, router } from 'expo-router';
import { Storage as store } from 'expo-sqlite/kv-store';

import RootLayout from '@/app/_layout';
import Start from '@/app/index';
import * as database from './database';
import { getActiveSession } from './sessions';

jest.mock('expo-router', () => ({ Redirect: jest.fn(() => null), router: { push: jest.fn(), replace: jest.fn() }, Stack: 'Stack', usePathname: () => '/' }));
jest.mock('./sessions', () => ({ getActiveSession: jest.fn(async () => null) }));
jest.mock('@/adapters/geofence', () => ({}));
jest.mock('@/proximity/NearbyRuntime', () => ({ NearbyRuntime: () => null }));
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: 'SafeAreaView',
}));
jest.mock('@/kit', () => ({ art: {}, kit: {}, fonts: {} }));

let root: Root;
beforeEach(() => {
  root = createRoot();
  jest.clearAllMocks();
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.restoreAllMocks();
});

function button(label: string) {
  return root.container.queryAll((node) => node.props.accessibilityLabel === label && !!node.props.onClick)[0];
}

it('offers recovery for a returning driver with an active road journal', async () => {
  jest.mocked(store.getItemAsync).mockResolvedValue('1');
  jest.mocked(getActiveSession).mockResolvedValueOnce({ mode: 'road' } as NonNullable<Awaited<ReturnType<typeof getActiveSession>>>);
  await act(async () => root.render(<Start />));
  expect(Redirect).not.toHaveBeenCalled();
  await act(async () => button('주행 기록 복구').props.onClick());
  expect(router.push).toHaveBeenCalledWith('/recovery');
});

it('waits for the first tap to persist before opening G02, then skips G01 on relaunch', async () => {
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
  expect(router.replace).toHaveBeenCalledWith('/permissions');
  expect(Redirect).not.toHaveBeenCalled();

  await act(async () => root.unmount());
  root = createRoot();
  jest.mocked(Redirect).mockClear();
  await act(async () => root.render(<Start />));
  expect(button('시작하기')).toBeUndefined();
  expect(jest.mocked(Redirect).mock.lastCall?.[0].href).toBe('/explore');
  expect(store.setItemAsync).toHaveBeenCalledTimes(1);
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
