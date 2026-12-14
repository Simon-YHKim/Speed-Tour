import * as Location from 'expo-location';
import { router } from 'expo-router';
import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

import Saved from '@/app/(tabs)/saved';
import Search from '@/app/search';
import { getTripVenue, listSaved, type SavedVenue, setSaved, setTripVenue, subscribeSaved } from '@/storage/saved';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
  useFocusEffect: (effect: () => () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(async () => true),
  requestForegroundPermissionsAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/storage/saved', () => ({
  getTripVenue: jest.fn(), listSaved: jest.fn(), setSaved: jest.fn(), setTripVenue: jest.fn(), subscribeSaved: jest.fn(),
}));

let root: Root;
let bookmarks: SavedVenue[];
let trip: string | null;
const listeners = new Set<() => void>();
const name = '아키나산 · 하루나산';

beforeEach(() => {
  jest.clearAllMocks();
  root = createRoot();
  bookmarks = [];
  trip = null;
  jest.mocked(listSaved).mockImplementation(async () => bookmarks);
  jest.mocked(getTripVenue).mockImplementation(async () => trip);
  jest.mocked(subscribeSaved).mockImplementation((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  });
  jest.mocked(setTripVenue).mockImplementation(async (id) => {
    trip = id;
    listeners.forEach((listener) => listener());
  });
  jest.mocked(setSaved).mockImplementation(async (id, on) => {
    bookmarks = on ? [{ venue_id: id, saved_utc_ms: 123 }, ...bookmarks] : bookmarks.filter((row) => row.venue_id !== id);
    listeners.forEach((listener) => listener());
  });
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
    granted: false, canAskAgain: true, expires: 'never', status: 'denied' as Location.LocationPermissionResponse['status'],
  });
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
});

afterEach(async () => { await act(async () => root.unmount()); });

function buttons(label: string) {
  return root.container.queryAll((node) => node.props.accessibilityLabel === label && !!node.props.onClick);
}

async function press(label: string, index = 0) {
  const button = buttons(label)[index];
  expect(button).toBeDefined();
  await act(async () => button.props.onClick());
}

it('preserves an archive-only query without reporting an empty search', async () => {
  await act(async () => root.render(<Search />));
  expect(buttons('전체 아카이브 · 325개 항목')).toHaveLength(1);
  const input = root.container.queryAll(node => node.props.accessibilityLabel === '코스명, 지역, 설명 검색' && !!node.props.onChangeText)[0];
  await act(async () => input.props.onChangeText(' 알자스 '));
  expect(root.container.queryAll(node => node.children.includes('검색 결과가 없어요.'))).toHaveLength(0);
  await press('전체 아카이브에서 검색 · 1개');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/archive', params: { query: '알자스' } });
});

it('reflects an unsaved destination and subsequent bookmark edits across both screens', async () => {
  await act(async () => root.render(<><Search /><Saved /></>));
  await press(`${name} 이번 목적지로`);
  expect(buttons(`${name}, 알림 가능한 진입점 있음, 이번 목적지`)).toHaveLength(1);
  expect(buttons(`${name} 저장`).map((button) => button.props.accessibilityState.checked)).toEqual([false, false]);
  expect(setSaved).not.toHaveBeenCalled();
  await press('진입점 방향');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/guide/[id]', params: { id: 'JP01' } });
  await press(`${name} 저장`, 1);
  expect(buttons(`${name} 저장`).map((button) => button.props.accessibilityState.checked)).toEqual([true, true]);
  expect(trip).toBe('JP01');
  await press(`${name} 목적지 해제`, 1);
  expect(buttons('진입점 방향')).toHaveLength(0);
  await press(`${name}, 알림 가능한 진입점 있음`);
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]', params: { id: 'JP01' } });
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.getLastKnownPositionAsync).not.toHaveBeenCalled();
}, 20_000);

it('keeps search navigation available when storage fails and exposes a read retry and write error', async () => {
  jest.mocked(listSaved).mockRejectedValueOnce(new Error('database unavailable'));
  await act(async () => root.render(<Search />));
  expect(buttons(`${name} 저장`)[0].props.accessibilityState.disabled).toBe(true);
  await press('지도에서 보기');
  expect(router.navigate).toHaveBeenCalledWith('/explore');
  await press('다시 불러오기');
  expect(buttons(`${name} 저장`)[0].props.accessibilityState.disabled).toBe(false);
  jest.mocked(setSaved).mockRejectedValueOnce(new Error('disk full'));
  await press(`${name} 저장`);
  expect(root.container.queryAll((node) => node.props.accessibilityRole === 'alert')).not.toHaveLength(0);
  expect(buttons(`${name} 저장`)[0].props.accessibilityState.checked).toBe(false);
});

it('sorts by cached entry distance only after the user selects distance sort', async () => {
  bookmarks = [
    { venue_id: 'SS1', saved_utc_ms: 123 },
    { venue_id: 'JP01', saved_utc_ms: 100 },
    { venue_id: 'JP09', saved_utc_ms: null },
  ];
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
    granted: true, canAskAgain: true, expires: 'never', status: 'granted' as Location.LocationPermissionResponse['status'],
  });
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue({
    coords: { latitude: 36.483111, longitude: 138.8965, accuracy: 10,
      altitude: null, altitudeAccuracy: null, heading: null, speed: null },
    timestamp: 123,
  });
  const courses = () => root.container.queryAll((node) => node.props.accessibilityRole === 'link' && !!node.props.onClick)
    .map((node) => node.props.accessibilityLabel.split(',')[0]);
  await act(async () => root.render(<Saved />));
  expect(courses()).toEqual(['미시령 옛길', name, '핫포가하라']);
  await press('거리순');
  expect(courses()).toEqual([name, '미시령 옛길', '핫포가하라']);
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
});
