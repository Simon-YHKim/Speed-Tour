import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { act } from 'react';
import { AppState } from 'react-native';
import { createRoot } from 'test-renderer';

import Briefing from '@/app/circuit/briefing';
import Place from '@/app/circuit/[id]';
import Records from '@/app/circuit/records';
import Codriver from '@/app/codriver';
import * as storage from '@/circuit/storage';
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
jest.mock('@/profile/store', () => ({
  bindSessionVehicle: jest.fn(async () => {}), readSessionVehicle: jest.fn(async () => ({ name: '당시 차량 스냅샷' })),
}));
jest.mock('@/nearby/useNearbyLocation', () => ({ useNearbyLocation: jest.fn() }));
jest.mock('@/storage/useSaved', () => ({ useSaved: () => ({ savedIds: new Set(), canEdit: true }) }));
jest.mock('@/nearby/MissionMap', () => ({ MissionMap: () => null }));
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
  await press('7장면 체험');
  for (const label of ['첫 계측선 통과 대기', '임시 랩 계측 중', 'GPS 신호 없음', '새 랩 대기', '임시 랩 계측 중', '임시 랩 계측 중']) {
    expect(text('체험 · 가상 데이터')).toHaveLength(1);
    expect(text(label)).toHaveLength(1);
    if (label === 'GPS 신호 없음') {
      expect(root.container.queryAll(node => node.props.accessibilityLabel?.includes('차량 위치 대기'))).not.toHaveLength(0);
      expect(root.container.queryAll(node => node.type === 'RNSVGCircle')).toHaveLength(0);
    }
    await press('다음 장면');
  }
  expect(text('피트 레인 · 계측 중단')).toHaveLength(1);
  await press('체험 마치기');
  expect(text('✓ 가상 결과 · 기록 저장 안 함')).toHaveLength(1);
  expect(button('세션 종료')).toBeUndefined();
  await press('다시 체험');
  expect(text('첫 계측선 통과 대기')).toHaveLength(1);
  await press('체험 닫기');
  expect(button('현장 세션 준비')).toBeDefined();
  expect(find).not.toHaveBeenCalled();
  expect(useNearbyLocation).not.toHaveBeenCalled();
  expect(count()).toBe(0);
});
it('updates the diagram, capability labels and both actions with the selected layout', async () => {
  await render(<Place />);
  expect(text('3.908')).toHaveLength(1);
  await press('A 코스');
  expect(text('2.577')).toHaveLength(1);
  expect(text('임시 · 선택')).toHaveLength(1);
  await press('7장면 체험');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/circuit/briefing', params: {
    id: 'KR-INJE', layout: 'KR-INJE::north', mode: 'demo',
  } });
  await press('B 코스');
  expect(text('1.375')).toHaveLength(1);
  expect(text('미지원')).toHaveLength(2);
  expect(button('현장 세션 준비')).toBeUndefined();
  expect(button('7장면 체험')).toBeUndefined();
  await press('남 코스 도면 확대');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/archive/[id]', params: {
    id: 'KR-INJE', layout: 'KR-INJE::south',
  } });
});
it('rejects an unsupported layout even on direct entry', async () => {
  useLocalSearchParams.mockReturnValue({ id: 'KR-INJE', layout: 'KR-INJE::south' });
  await render(<Briefing />);
  expect(button('현장 세션 준비')).toBeUndefined();
  expect(button('도면 보기')).toBeDefined();
  expect(count()).toBe(0);
});
it('resets authorization on return and never treats a missing or stale fix as ready', async () => {
  await render(<Briefing />);
  await press('현장 세션 준비');
  await press('폐쇄 운영');
  await press('피트의 안전한');
  await press('임시 계측을');
  expect(text('GPS 신호 대기')).toHaveLength(1);
  expect(button('현장 세션 시작')?.props.accessibilityState.disabled).toBe(true);
  await press('뒤로 가기');
  useNearbyLocation.mockReturnValue({ find, stop: jest.fn(), fix: { timestamp: Date.now() - 9000,
    coords: { latitude: 38.000419, longitude: 128.2913617, accuracy: 3, speed: 0 } } });
  await press('현장 세션 준비');
  for (const label of ['폐쇄 운영', '피트의 안전한', '임시 계측을']) {
    expect(button(label).props.accessibilityState.checked).toBe(false);
  }
  expect(text('GPS 신호 대기')).toHaveLength(1);
  expect(count()).toBe(0);
});
it('records elapsed time without lap timing when optional consent is not given', async () => {
  useNearbyLocation.mockReturnValue({ find, stop: jest.fn(), fix: { timestamp: Date.now(),
    coords: { latitude: 38.000419, longitude: 128.2913617, accuracy: 12, speed: 0 } } });
  await render(<Briefing />);
  await press('현장 세션 준비');
  await press('폐쇄 운영');
  await press('피트의 안전한');
  await press('현장 세션 시작');
  expect(text('랩 계측 안 함')).toHaveLength(1);
  expect(db.prepare('SELECT gate_id FROM sessions').get().gate_id).toBeNull();
  await press('피트 · 세션 관리');
  expect(button('세션 종료')).toBeUndefined();
  await press('안전한 곳에 정차');
  await press('새 구간으로 계속');
  expect(count()).toBe(1);
});
it('can inspect the checkpoint after an end failure without sealing it or starting a second session', async () => {
  useNearbyLocation.mockReturnValue({ find, stop: jest.fn(), fix: { timestamp: Date.now(),
    coords: { latitude: 38.000419, longitude: 128.2913617, accuracy: 3, speed: 0 } } });
  await render(<Briefing />);
  await press('현장 세션 준비');
  await press('폐쇄 운영');
  await press('피트의 안전한');
  await press('현장 세션 시작');
  await press('피트 · 세션 관리');
  await press('안전한 곳에 정차');
  const save = jest.spyOn(storage, 'saveCircuit').mockRejectedValueOnce(new Error('disk full'));
  try {
    await press('세션 종료 · 저장');
    expect(text('세션을 저장하지 못했어요')).toHaveLength(1);
    expect(button('새 구간으로 계속')).toBeUndefined();
    expect(router.replace).not.toHaveBeenCalled();
    const row = db.prepare('SELECT * FROM sessions').get();
    expect(row.status).toBe('active');
    await press('복구 가능한 기록 확인');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/circuit/records', params: { sessionId: row.session_id, review: '1' } });
    useLocalSearchParams.mockReturnValue({ sessionId: row.session_id, review: '1' });
    await render(<><Briefing /><Records /></>);
    expect(button('마지막 저장 시점에 종료')).toBeUndefined();
    await press('같은 기록 다시 저장');
    expect(save.mock.calls[0][0]).toEqual(save.mock.calls[1][0]);
    expect(count()).toBe(1);
    expect(db.prepare('SELECT * FROM sessions').get()).toMatchObject({ status: 'completed', session_id: row.session_id });
  } finally {
    save.mockRestore();
  }
});
it('requires an explicit confirmation and opt-in and closes without a fabricated lap', async () => {
  useNearbyLocation.mockReturnValue({ find, stop: jest.fn(), fix: { timestamp: Date.now(),
    coords: { latitude: 38.000419, longitude: 128.2913617, accuracy: 3, speed: 0 } } });
  await render(<Briefing />);
  await press('현장 세션 준비');
  expect(count()).toBe(0);
  await press('폐쇄 운영');
  await press('피트의 안전한');
  await press('임시 계측을');
  await press('현장 세션 시작');
  expect(count()).toBe(1);
  expect(text('GPS 신호 없음')).toHaveLength(1);
  await press('피트 · 세션 관리');
  await press('안전한 곳에 정차');
  await press('세션 종료 · 저장');
  const row = db.prepare('SELECT * FROM sessions').get();
  expect(row.status).toBe('completed');
  expect(row.gate_id).toBeTruthy();
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/circuit/records', params: { sessionId: row.session_id } });
  useLocalSearchParams.mockReturnValue({ sessionId: row.session_id });
  await render(<Records />);
  expect(text('참고 랩')).toHaveLength(1);
  expect(text('당시 차량 스냅샷')).toHaveLength(1);
  expect(db.prepare('SELECT count(*) AS n FROM laps').get().n).toBe(0);
});
it('persists separate preview preferences, falls back to text and suppresses cues on signal loss', async () => {
  await render(<Codriver />);
  expect(button('음성 + 화면')).toBeUndefined();
  await press('연습 옵션');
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
    await press('연습 옵션');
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
    await press('연습 옵션');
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
    await press('연습 옵션');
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
