import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { act } from 'react';
import { createRoot } from 'test-renderer';

import Briefing from '@/app/circuit/briefing';
import Records from '@/app/circuit/records';
import Codriver from '@/app/codriver';
import { useNearbyLocation } from '@/nearby/useNearbyLocation';
import { getDatabase } from '@/storage/database';
import { sessionDatabase } from '../../tests/support/sessionDatabase';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: jest.fn(), usePreventRemove: jest.fn(),
  useFocusEffect: effect => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('expo-speech', () => ({ stop: jest.fn(async () => {}), speak: jest.fn(), getAvailableVoicesAsync: jest.fn(async () => []) }));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('@/storage/database', () => ({ getDatabase: jest.fn() }));
jest.mock('@/profile/store', () => ({ bindSessionVehicle: jest.fn(async () => {}) }));
jest.mock('@/nearby/useNearbyLocation', () => ({ useNearbyLocation: jest.fn() }));
jest.mock('@/adapters/location', () => ({
  tickNow: () => 10000, foreground: () => true, onForegroundChange: () => ({ remove() {} }),
  watchDrive: async () => ({ remove() {} }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 20, left: 0, right: 0 }) }));

let root, db;
const find = jest.fn();
const render = component => act(async () => root.render(component));
const button = label => root.container.queryAll(n => n.props.accessibilityLabel?.startsWith(label) && n.props.onClick)[0];
const press = label => act(async () => button(label).props.onClick());
const text = value => root.container.queryAll(n => n.children.includes(value));
const count = () => db.prepare('SELECT count(*) AS n FROM sessions').get().n;
beforeEach(() => {
  jest.clearAllMocks();
  const mem = sessionDatabase();
  db = mem.db;
  getDatabase.mockResolvedValue({ ...mem.connection, getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args) });
  useLocalSearchParams.mockReturnValue({ id: 'KR-INJE', layout: 'KR-INJE::full' });
  useNearbyLocation.mockReturnValue({ find, stop: jest.fn(), fix: null });
  root = createRoot();
});
afterEach(async () => { await act(async () => root.unmount()); db.close(); });

it('can practice all seven scenes without asking for location or opening a journal', async () => {
  await render(<Briefing />);
  await press('인제 모의 체험');
  for (let i = 0; i < 6; i++) await press('다음 지점');
  expect(text('두 번째 통과')).toHaveLength(1);
  await press('체험 마치기');
  expect(find).not.toHaveBeenCalled();
  expect(count()).toBe(0);
});
it('rejects an unsupported layout even on direct entry', async () => {
  useLocalSearchParams.mockReturnValue({ id: 'KR-INJE', layout: 'KR-INJE::south' });
  await render(<Briefing />);
  expect(button('세션 준비')).toBeUndefined();
  expect(count()).toBe(0);
});
it('requires an explicit confirmation and opt-in and closes without a fabricated lap', async () => {
  useNearbyLocation.mockReturnValue({ find, stop: jest.fn(), fix: { timestamp: Date.now(),
    coords: { latitude: 38.000419, longitude: 128.2913617, accuracy: 3, speed: 0 } } });
  await render(<Briefing />);
  await press('세션 준비');
  expect(count()).toBe(0);
  await press('정차 중이며');
  await press('임시 계측선으로');
  await press('참고 계측 시작');
  expect(count()).toBe(1);
  expect(text('신호 대기')).toHaveLength(1);
  await press('정차 후 세션 관리');
  await press('정차 확인');
  const row = db.prepare('SELECT * FROM sessions').get();
  expect(row.status).toBe('completed');
  expect(row.gate_id).toBeTruthy();
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/circuit/records', params: { sessionId: row.session_id } });
  useLocalSearchParams.mockReturnValue({ sessionId: row.session_id });
  await render(<Records />);
  expect(text('참고 랩')).toHaveLength(1);
  expect(db.prepare('SELECT count(*) AS n FROM laps').get().n).toBe(0);
});
it('persists separate preview preferences, falls back to text and suppresses cues on signal loss', async () => {
  await render(<Codriver />);
  await press('음성 + 화면');
  await press('일찍');
  await press('음성 미리듣기');
  expect(Speech.speak).not.toHaveBeenCalled();
  expect(text('한국어 음성을 사용할 수 없어 화면으로만 표시합니다.')).toHaveLength(1);
  await press('GPS 끊김 체험');
  expect(button('음성 미리듣기')).toBeUndefined();
  await press('인제 풀');
  await press('늦게');
  expect(db.prepare("SELECT lead FROM codriver_preferences WHERE kind='road'").get().lead).toBe('early');
  expect(db.prepare("SELECT lead FROM codriver_preferences WHERE kind='circuit'").get().lead).toBe('late');
  expect(count()).toBe(0);
});
