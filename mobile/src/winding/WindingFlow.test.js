import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { act } from 'react';
import { AppState } from 'react-native';
import { createRoot } from 'test-renderer';

import List from '@/app/winding';
import Direction from '@/app/winding/[id]';
import Briefing from '@/app/winding/[id]/briefing';
import Ready from '@/app/winding/[id]/ready';
import { drive } from '@/features/drive/controller';
import { refreshRegistration } from '@/adapters/geofence';
import { expireBanner } from '@/adapters/notifications';
import { getDatabase } from '@/storage/database';
import { findCourse } from './catalog';

jest.mock('expo-location', () => ({
  Accuracy: { High: 4 }, getForegroundPermissionsAsync: jest.fn(), requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(), getLastKnownPositionAsync: jest.fn(), watchPositionAsync: jest.fn(),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: jest.fn(), useFocusEffect: effect => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
}));
jest.mock('@/storage/database', () => ({ getDatabase: jest.fn(), StorageError: class extends Error {} }));
jest.mock('@/adapters/geofence', () => ({ refreshRegistration: jest.fn() }));
jest.mock('@/adapters/notifications', () => ({ expireBanner: jest.fn() }));

let root;
const remove = jest.fn();
const db = { getFirstAsync: jest.fn(), runAsync: jest.fn() };
const initialAppState = AppState.currentState;
const point = findCourse('SS1').entry;
const sample = () => ({ timestamp: Date.now(), coords: { latitude: point.lat, longitude: point.lon, accuracy: 5, speed: 0 } });
const controls = (label, role = 'button') => root.container.queryAll(node =>
  node.props.accessibilityRole === role && node.props.accessibilityLabel === label);
const render = async element => act(async () => root.render(element));
const click = async (label, role) => act(async () => controls(label, role)[0].props.onClick());

beforeEach(() => {
  jest.clearAllMocks();
  AppState.currentState = 'active';
  useLocalSearchParams.mockReturnValue({ id: 'SS1', direction: 'BA' });
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
  Location.hasServicesEnabledAsync.mockResolvedValue(true);
  Location.getLastKnownPositionAsync.mockResolvedValue(null);
  Location.watchPositionAsync.mockResolvedValue({ remove });
  db.getAllAsync = jest.fn().mockResolvedValue([]);
  db.getFirstAsync.mockImplementation(async sql => sql.includes('trace_enabled') ? { trace_enabled: 0 }
    : sql.includes('trip_venue_id') ? { trip_venue_id: null } : null);
  db.runAsync.mockResolvedValue({ changes: 1 });
  getDatabase.mockResolvedValue(db);
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  AppState.currentState = initialAppState;
  jest.restoreAllMocks();
});

it('arms sensor review only for the new command after opt-in and reads the road lead setting', async () => {
  const arm = jest.spyOn(drive, 'prepareTrial').mockImplementation(() => {});
  Location.getLastKnownPositionAsync.mockResolvedValue(sample());
  db.getFirstAsync.mockImplementation(async sql => sql.includes('codriver_preferences') ? { lead: 'early' }
    : sql.includes('trace_enabled') ? { trace_enabled: 0 } : null);
  await render(<Ready />);
  expect(controls('코드라이버 무음 검증', 'switch')[0].props.accessibilityState.checked).toBe(false);
  await click('코드라이버 무음 검증', 'switch');
  expect(arm).not.toHaveBeenCalled();
  await click('안전한 곳에 정차했어요', 'checkbox');
  await click('일지 시작');
  expect(arm).toHaveBeenCalledWith(router.replace.mock.calls[0][0].params.cmd, 9);
  expect(db.runAsync).not.toHaveBeenCalled();
});

it('opens the full list without location and only asks for foreground permission on a tap', async () => {
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  await render(<List />);
  expect(controls('근처', 'radio')[0].props.accessibilityState.disabled).toBe(true);
  expect(controls('전체', 'radio')[0].props.accessibilityState.checked).toBe(true);
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  const [row] = root.container.queryAll(node => node.props.accessibilityLabel?.startsWith('미시령 옛길,'));
  await act(async () => row.props.onClick());
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]', params: { id: 'SS1' } });
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
  Location.getLastKnownPositionAsync.mockResolvedValue(sample());
  await click('현재 위치로 찾기');
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(controls('근처', 'radio')[0].props.accessibilityState.checked).toBe(true);
  await click('전체', 'radio');
  expect(controls('전체', 'radio')[0].props.accessibilityState.checked).toBe(true);
});

it('passes the confirmed direction to guide and briefing and blocks ready for browse-only deep links', async () => {
  await render(<Direction />);
  expect(controls('A 진입에서 B 진출 방향', 'radio')[0].props.accessibilityState.checked).toBe(true);
  expect(controls('B 진입에서 A 진출 방향', 'radio')).toHaveLength(0);
  await click('진입점 방향');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/guide/[id]', params: { id: 'SS1', direction: 'AB', endpoint: 'entry' } });
  await click('이 방향으로 브리핑');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]/briefing', params: { id: 'SS1', direction: 'AB' } });
  await render(<Briefing />);
  expect(root.container.queryAll(node => node.props.accessibilityLabel === 'A 진입에서 B 진출 방향')).toHaveLength(1);
  expect(root.container.queryAll(node => node.children.includes('공도에서는 교통 법규와 제한속도를 지켜 주세요.'))).toHaveLength(1);
  await click('기록 준비');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]/ready', params: { id: 'SS1', direction: 'AB' } });
  await click('길 이야기');
  expect(root.container.queryAll(node => node.children.includes('자료 출처'))).toHaveLength(1);
  await click('닫기');
  useLocalSearchParams.mockReturnValue({ id: 'JP09' });
  await render(<Briefing />);
  expect(controls('기록 준비')).toHaveLength(0);
  expect(controls('진입점 방향')[0].props.accessibilityState.disabled).toBe(true);
  const reads = getDatabase.mock.calls.length;
  await render(<Ready />);
  expect(controls('일지 시작')).toHaveLength(0);
  expect(Location.getForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(getDatabase).toHaveBeenCalledTimes(reads);
});

it('keeps the briefing bookmark, trip destination and record start independent', async () => {
  await render(<Briefing />);
  await click('미시령 옛길 저장', 'checkbox');
  expect(db.runAsync).toHaveBeenCalledTimes(1);
  expect(db.runAsync).toHaveBeenLastCalledWith(expect.stringContaining('INSERT INTO saved_venues'), ['SS1', expect.any(Number)]);
  await click('이번 목적지로');
  expect(db.runAsync).toHaveBeenCalledTimes(2);
  expect(db.runAsync).toHaveBeenLastCalledWith(expect.stringContaining('SET trip_venue_id'), ['SS1', 1]);
  expect(router.replace).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});

it.each([Direction, Briefing, Ready])('provides a way back to the catalog for an invalid ID', async Component => {
  useLocalSearchParams.mockReturnValue({ id: 'missing' });
  await render(<Component />);
  await click('와인딩 목록');
  expect(router.replace).toHaveBeenCalledWith('/winding');
});

it('persists consent, rejects mocked and stale samples, and sends one manual start after arrival', async () => {
  await render(<Ready />);
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(db.getFirstAsync).toHaveBeenCalledWith(expect.stringContaining('trace_enabled'));
  await click('정밀 궤적 보관', 'switch');
  expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('UPDATE preferences'), 1);
  expect(controls('정밀 궤적 보관', 'switch')[0].props.accessibilityState.checked).toBe(true);
  const receive = Location.watchPositionAsync.mock.calls[0][1];
  for (const bad of [{ ...sample(), mocked: true }, { ...sample(), timestamp: Date.now() - 21_000 }]) {
    await act(async () => receive(bad));
    expect(controls('일지 시작')).toHaveLength(0);
    expect(controls('위치 권한 확인')).toHaveLength(1);
  }
  for (const coords of [{ speed: 3 }, { speed: null }, { speed: 0, accuracy: 70 }]) {
    await act(async () => receive({ ...sample(), coords: { ...sample().coords, ...coords } }));
    expect(controls('안전한 곳에 정차했어요', 'checkbox')[0].props.accessibilityState.disabled).toBe(true);
    expect(controls('일지 시작')[0].props.accessibilityState.disabled).toBe(true);
  }
  await act(async () => receive(sample()));
  expect(controls('일지 시작')[0].props.accessibilityState.disabled).toBe(true);
  await click('안전한 곳에 정차했어요', 'checkbox');
  expect(router.replace).not.toHaveBeenCalled();
  const [button] = controls('일지 시작');
  expect(button.props.accessibilityState.disabled).toBe(false);
  await act(async () => { button.props.onClick(); button.props.onClick(); });
  expect(router.replace).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/drive', params: {
    venueId: 'SS1', direction: 'AB', cmd: expect.stringMatching(/^[0-9a-z]+-[0-9a-z]+$/),
  } });
  expect(db.runAsync).toHaveBeenCalledTimes(1);
});

it('blocks start until the previous session can be read, even outside the arrival radius', async () => {
  getDatabase.mockRejectedValue(new Error('storage unavailable'));
  const fix = sample();
  fix.coords.latitude += 0.02;
  Location.getLastKnownPositionAsync.mockResolvedValue(fix);
  await render(<Ready />);
  expect(controls('정밀 궤적 보관', 'switch')[0].props.accessibilityState.disabled).toBe(true);
  expect(controls('일지 시작')).toHaveLength(0);
  expect(root.container.queryAll(node => node.children.includes('이전 일지를 확인하지 못했어요. 다시 시도해 주세요.'))).toHaveLength(1);
  getDatabase.mockResolvedValue(db);
  await click('다시 확인');
  await click('안전한 곳에 정차했어요', 'checkbox');
  expect(controls('일지 시작')[0].props.accessibilityState.disabled).toBe(false);
  expect(router.replace).not.toHaveBeenCalled();
});

it.each(['JP01', 'SS1'])('offers an existing %s journal before asking for a fix or starting another', async venue => {
  const readPreference = db.getFirstAsync.getMockImplementation();
  db.getFirstAsync.mockImplementation(sql => sql.includes("s.status = 'active'")
    ? Promise.resolve({ session_id: 'earlier', venue_id: venue, status: 'active' }) : readPreference(sql));
  await render(<Ready />);
  expect(controls('일지 시작')).toHaveLength(0);
  expect(controls('정밀 궤적 보관', 'switch')[0].props.accessibilityState.disabled).toBe(true);
  expect(router.replace).not.toHaveBeenCalled();
  await click('이전 일지 확인');
  expect(router.replace.mock.calls).toEqual([['/recovery']]);
  expect(db.runAsync).not.toHaveBeenCalled();
});

it('only shows the course alert setting for courses with an alert anchor', async () => {
  await render(<Direction />);
  await click('이 코스 근처 알림, 받기');
  expect(db.runAsync).toHaveBeenLastCalledWith(expect.stringContaining('UPDATE SET muted'), 'SS1', 1);
  await click('이 코스 근처 알림, 받지 않기');
  expect(db.runAsync).toHaveBeenLastCalledWith(expect.stringContaining('UPDATE SET muted'), 'SS1', 0);
  expect(refreshRegistration).toHaveBeenCalledTimes(2);
  // Muting clears that course's in-app banner; unmuting leaves banners alone.
  expect(expireBanner.mock.calls).toEqual([['SS1']]);
  useLocalSearchParams.mockReturnValue({ id: 'JP09' });
  await render(<Direction />);
  expect(root.container.queryAll(node => node.children.includes('이 코스 근처 알림'))).toHaveLength(0);
});

it('disables start when a cached device fix expires without further callbacks', async () => {
  jest.useFakeTimers();
  try {
    Location.getLastKnownPositionAsync.mockResolvedValue({ ...sample(), timestamp: Date.now() - 19_000 });
    await render(<Ready />);
    await click('안전한 곳에 정차했어요', 'checkbox');
    expect(controls('일지 시작')[0].props.accessibilityState.disabled).toBe(false);
    await act(async () => jest.advanceTimersByTime(1_000));
    expect(controls('일지 시작')).toHaveLength(0);
    expect(controls('위치 권한 확인')).toHaveLength(1);
    expect(router.replace).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

it('counts courses with a saved journal against the courses that allow one, and stamps them in the list', async () => {
  const journal = (id, venue) => ({ session_id: id, venue_id: venue, status: 'completed', has_trace: 0, trace_opted_in: 0 });
  // SS20 is browse-only now: its old journal keeps a stamp but does not count toward the 50.
  db.getAllAsync = jest.fn().mockResolvedValue([journal('a', 'SS1'), journal('b', 'SS1'), journal('c', 'X9'), journal('d', 'SS20')]);
  await render(<List />);
  expect(root.container.queryAll(node => node.children.includes('일지 가능 50곳 중 2곳의 일지를 남겼어요'))).toHaveLength(1);
  const rows = root.container.queryAll(node => node.props.accessibilityRole === 'button'
    && typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.includes('일지 있음'));
  // FlatList renders only the first rows; every stamped row must be one with a journal, and SS1 is on top.
  const stamped = rows.map(row => row.props.accessibilityLabel.split(',')[0]);
  expect(stamped).toContain('미시령 옛길');
  expect(stamped.every(name => ['미시령 옛길', '헌화로'].includes(name))).toBe(true);

  db.getAllAsync.mockResolvedValue([]);
  await act(async () => { root.unmount(); root = createRoot(); });
  await render(<List />);
  expect(root.container.queryAll(node => node.children.includes('아직 일지를 남긴 고갯길이 없어요'))).toHaveLength(1);
  delete db.getAllAsync;
});
