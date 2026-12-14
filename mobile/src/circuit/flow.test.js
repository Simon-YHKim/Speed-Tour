import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { act } from 'react';
import { AppState } from 'react-native';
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

it('previews short Korean by default and stops the previous reading when comparing phrases', async () => {
  const previous = AppState.currentState;
  AppState.currentState = 'active';
  try {
    Speech.getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'ko-KR', identifier: 'local-ko' }]);
    await render(<Codriver />);
    expect(text('60미터. 오른쪽 크게, 이어서 왼쪽.')).toHaveLength(1);
    expect(text('왼쪽 굽이')).toHaveLength(1);
    expect(button('음성 미리듣기')).toBeUndefined();
    await press('음성 + 화면');
    await press('음성 미리듣기');
    expect(Speech.speak).toHaveBeenCalledWith('육십 미터. 오른쪽 크게, 이어서 왼쪽.',
      expect.objectContaining({ voice: 'local-ko' }));
    const { onDone } = Speech.speak.mock.calls[0][1];
    Speech.stop.mockClear();
    await press('문장형');
    expect(Speech.stop).toHaveBeenCalled();
    await act(async () => onDone());
    expect(text('미리듣기가 끝났어요.')).toHaveLength(0);
    expect(text('약 60미터 앞, 오른쪽으로 크게 굽습니다. 이어서 왼쪽 굽이입니다.')).toHaveLength(1);
    await press('짧게');
    await press('GPS 끊김 체험');
    expect(text('왼쪽 굽이')).toHaveLength(0);
    await press('신호 복구 체험');
    await press('다음 노트');
    expect(text('60미터. 왼쪽 굽이.')).toHaveLength(1);
    expect(Speech.speak).toHaveBeenCalledTimes(1);
    expect(find).not.toHaveBeenCalled();
    expect(count()).toBe(0);
  } finally {
    AppState.currentState = previous;
  }
});

it('follows spoken turns, stops on request, and ignores callbacks from the old cue', async () => {
  const previous = AppState.currentState;
  AppState.currentState = 'active';
  try {
    Speech.getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'ko-KR', identifier: 'local-ko' }]);
    await render(<Codriver />);
    await press('음성 + 화면');
    await press('리듬 듣기');
    const [words, options] = Speech.speak.mock.calls[0];
    expect(words).toBe('육십 미터, 오른쪽 크게, 이어서 왼쪽.');
    expect(options.rate).toBeGreaterThan(1);
    await act(async () => options.onBoundary({ charIndex: words.indexOf('오른쪽') }));
    expect(text('첫 굽이')).toHaveLength(1);
    await act(async () => options.onBoundary({ charIndex: words.indexOf('이어서') }));
    expect(text('다음 굽이')).toHaveLength(1);
    await press('듣기 중지');
    await act(async () => { options.onDone(); options.onBoundary({ charIndex: 0 }); });
    expect(text('미리듣기가 끝났어요.')).toHaveLength(0);
    expect(text('다음 굽이')).toHaveLength(0);
    expect(button('리듬 듣기')).toBeDefined();
  } finally { AppState.currentState = previous; }
});

it('hides both turns for ear practice, reveals on demand, and restores text if speech fails', async () => {
  const previous = AppState.currentState;
  AppState.currentState = 'active';
  try {
    await render(<Codriver />);
    expect(button('가리고 듣기')).toBeUndefined();
    await press('음성 + 화면');
    Speech.getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'ko-KR', identifier: 'local-ko' }]);
    await press('가리고 듣기');
    await act(async () => Speech.speak.mock.calls[0][1].onDone());
    expect(text('큰 오른쪽 굽이')).toHaveLength(0);
    expect(text('왼쪽 굽이')).toHaveLength(0);
    expect(text('60미터. 오른쪽 크게, 이어서 왼쪽.')).toHaveLength(0);
    await press('답 보기');
    expect(text('왼쪽 굽이')).toHaveLength(1);
    await press('가리고 듣기');
    expect(text('한국어 음성을 사용할 수 없어 화면으로만 표시합니다.')).toHaveLength(1);
    expect(text('왼쪽 굽이')).toHaveLength(1);
    expect(count()).toBe(0);
    expect(find).not.toHaveBeenCalled();
  } finally { AppState.currentState = previous; }
});
