import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import * as Location from 'expo-location';
import { Redirect, router } from 'expo-router';
import { act } from 'react';
import { Alert, AppState, Dimensions } from 'react-native';
import { createRoot } from 'test-renderer';
import Hud from '@/app/drive';
import Rest from '@/app/drive/rest';
import Recovery from '@/app/recovery';
import { getDatabase } from '@/storage/database';
import { getActiveSession, startRoadSession } from '@/storage/sessions';
import { sessionDatabase } from '../../../tests/support/sessionDatabase';
import { drive } from './controller';

jest.mock('@/storage/database', () => ({ getDatabase: jest.fn() }));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-location', () => ({ Accuracy: { High: 4 }, getForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(), watchPositionAsync: jest.fn() }));
jest.mock('expo-router', () => ({
  Redirect: jest.fn(() => null), router: { replace: jest.fn(), push: jest.fn() },
  useIsFocused: () => true, usePreventRemove: jest.fn(),
  useLocalSearchParams: () => ({ cmd: 'manual-map', venueId: 'SS1', direction: 'AB' }),
  useFocusEffect: effect => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 20, left: 0, right: 0 }) }));

let root, db;
const oldState = AppState.currentState;
const originalWindow = Dimensions.get('window');
const screen = async element => act(async () => root.render(element));
const resize = (width, height, fontScale = 1) => Dimensions.set({ window: { width, height, scale: 1, fontScale } });
const button = label => root.container.queryAll(n => n.props.accessibilityLabel === label && n.props.onClick)[0];
const tap = async label => act(async () => button(label).props.onClick());
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  AppState.currentState = 'active';
  const memory = sessionDatabase();
  db = memory.db;
  getDatabase.mockResolvedValue(memory.connection);
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
  Location.hasServicesEnabledAsync.mockResolvedValue(true);
  Location.watchPositionAsync.mockResolvedValue({ remove: jest.fn() });
  root = createRoot();
});
afterEach(async () => {
  await act(async () => root.unmount());
  if (drive.getSnapshot().phase === 'live') await drive.pause();
  await drive.discard();
  Dimensions.set({ window: originalWindow });
  AppState.currentState = oldState;
  db.close();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('uses one native watch through portrait, landscape, tablet and remount, then retries the failed W06 save', async () => {
  resize(360, 640, 2);
  drive.prepareStart({ cmd: 'manual-map', venueId: 'SS1', direction: 'AB' }, Date.now() + 20000);
  await screen(<Hud />);
  expect(button('정차 · 마무리')).toBeDefined();
  const start = await getActiveSession();
  await act(async () => drive.enter({ cmd: 'another-tap', venueId: 'SS1', direction: 'AB' }));
  const receive = Location.watchPositionAsync.mock.calls[0][1];
  await act(async () => receive({ timestamp: Date.now(), coords: {
    latitude: 38.220203, longitude: 128.407758, speed: 0, accuracy: 4,
  } }));
  expect(root.container.queryAll(n => n.props.accessibilityLabel === '시속 0킬로미터').length).toBeGreaterThan(0);
  const instruments = root.container.queryAll(n => n.props.accessibilityLabel === '시속 0킬로미터' || n.type.startsWith('RNSVGSvgView'));
  expect(instruments[0].props.accessibilityLabel).toBe('시속 0킬로미터');
  expect(instruments[0].children.map(n => n.props.maxFontSizeMultiplier)).toEqual([1.2, 1.2]);
  for (const [w,h,scale] of [[844,390,1], [1024,680,1.4]]) {
    await act(async () => resize(w,h,scale));
    expect(button('정차 · 마무리')).toBeDefined();
    const svg = root.container.queryAll(n => n.type.startsWith('RNSVGSvgView'))[0];
    expect(svg.props.bbHeight).toBe('100%');
  }
  await act(async () => root.unmount());
  root = createRoot();
  await screen(<Hud />);
  expect(Location.watchPositionAsync).toHaveBeenCalledTimes(1);
  const after = await getActiveSession();
  expect([after.session_id, after.started_utc_ms]).toEqual([start.session_id, start.started_utc_ms]);
  await act(async () => jest.advanceTimersByTime(6000));
  expect(root.container.queryAll(n => n.props.accessibilityLiveRegion === 'polite' && n.children.includes('GPS 신호 대기'))).toHaveLength(1);
  expect(root.container.queryAll(n => n.props.accessibilityLabel?.includes('차량 위치 수신'))).toHaveLength(0);
  expect(root.container.queryAll(n => n.props.accessibilityLabel === '속도 미확인').length).toBeGreaterThan(0);
  await act(async () => receive({ timestamp: Date.now(), coords: {
    latitude: 38.220203, longitude: 128.407758, speed: 0, accuracy: 4,
  } }));
  expect(root.container.queryAll(n => n.children.includes('GPS 수신 복귀'))).toHaveLength(1);
  await act(async () => jest.advanceTimersByTime(6000));
  const confirm = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await tap('정차 · 마무리');
  expect(drive.getSnapshot().phase).toBe('live');
  await act(async () => confirm.mock.lastCall[2].find(opt => opt.text === '정차했어요').onPress());
  expect(Redirect.mock.lastCall[0].href).toBe('/drive/rest');
  await screen(<Rest />);
  expect(button('위치·권한 확인')).toBeDefined();
  expect(root.container.queryAll(n => n.props.accessibilityLabel?.startsWith('미확인, ') &&
    n.props.accessibilityLabel.endsWith('초'))).toHaveLength(1);
  const checkpoint = await getActiveSession();
  db.exec("CREATE TEMP TRIGGER fail_finish BEFORE UPDATE OF status ON sessions WHEN NEW.status='completed' BEGIN SELECT RAISE(ABORT,'disk full'); END");
  await tap('여기까지 저장');
  expect(button('진행 중 기록 복구')).toBeDefined();
  expect(root.container.queryAll(n => n.children.includes('일지를 저장하지 못했어요'))).toHaveLength(1);
  expect(button('다시 저장')).toBeDefined();
  expect(await getActiveSession()).toEqual(checkpoint);
  db.exec('DROP TRIGGER fail_finish');
  await act(async () => {
    const press = button('다시 저장').props.onClick;
    press(); press();
  });
  expect(router.replace).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/drive/result/[sessionId]', params: { sessionId: start.session_id } });
  expect(db.prepare("SELECT count(*) AS n FROM sessions WHERE status='completed'").get().n).toBe(1);
  const replay = await startRoadSession({ sessionId: 'another-tap', venueId: 'SS1', layoutId: 'SS1::road',
    direction: 'AB', startedUtcMs: Date.now(), traceOptedIn: false });
  expect(replay).toMatchObject({ session_id: start.session_id, status: 'completed' });
});

it('shows a cold G13 before starting GPS and discards only after explicit confirmation', async () => {
  await startRoadSession({ sessionId: 'recovery', venueId: 'SS1', layoutId: 'SS1::road', direction: 'AB',
    startedUtcMs: Date.now() - 8000, traceOptedIn: false });
  const confirm = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await screen(<Recovery />);
  expect(drive.getSnapshot()).toMatchObject({ phase: 'recovery', gapMs: 8000 });
  expect(Location.watchPositionAsync).not.toHaveBeenCalled();
  await tap('권한 확인');
  expect(router.push).toHaveBeenCalledWith('/permissions');
  await tap('기록 폐기…');
  expect((await getActiveSession()).session_id).toBe('recovery');
  await act(async () => confirm.mock.lastCall[2].find(option => option.style === 'destructive').onPress());
  expect(await getActiveSession()).toBeNull();
  expect(router.replace).toHaveBeenCalledWith('/explore');
});

it('offers a way out of G13 when no journal is open', async () => {
  await screen(<Recovery />);
  expect(drive.getSnapshot().phase).toBe('idle');
  expect(button('이어서 기록')).toBeUndefined();
  await tap('탐색으로');
  expect(router.replace).toHaveBeenCalledWith('/explore');
});

it('allows G13 to save the checkpoint even when location permission prevents resuming', async () => {
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false });
  const startedUtcMs = Date.now() - 15000;
  await startRoadSession({ sessionId: 'no-gps', venueId: 'SS1', layoutId: 'SS1::road', direction: 'AB',
    startedUtcMs, traceOptedIn: false });
  await screen(<Recovery />);
  expect(button('이어서 기록').props.accessibilityState.disabled).toBe(true);
  await tap('여기까지 저장');
  expect(Location.watchPositionAsync).not.toHaveBeenCalled();
  expect(drive.getSnapshot().row).toMatchObject({ session_id: 'no-gps', ended_utc_ms: startedUtcMs, elapsed_ms: 0 });
});
