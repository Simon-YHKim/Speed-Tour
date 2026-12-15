import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { useKeepAwake } from 'expo-keep-awake';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Storage } from 'expo-sqlite/kv-store';
import { act } from 'react';
import { AppState, Linking, StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import Explore from '@/app/modes';
import Settings from '@/app/(tabs)/settings';
import { joinMember, leaveMember } from '@/adapters/member';
import Guide from '@/app/guide/[id]';
import Permissions from '@/app/permissions';
import Venue from '@/app/venue/[id]';
import { configureNearby } from '@/adapters/geofence';
import { closeVisitAlert, ensureChannel } from '@/adapters/notifications';
import { getWindingCourse } from '@/data/winding';
import { hasActiveSession, readPreferences, readVisit, writeDisplay } from '@/storage/proximity';
import { writeTracePreference } from '@/storage/tracePreference';
import { useSaved } from '@/storage/useSaved';
import { color } from '@/theme';

jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) }, useLocalSearchParams: jest.fn(),
  useIsFocused: jest.fn(),
  useFocusEffect: effect => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }) }));
jest.mock('expo-location', () => ({ Accuracy: { High: 4 }, getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(), getBackgroundPermissionsAsync: jest.fn(), requestBackgroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(), getLastKnownPositionAsync: jest.fn(), watchPositionAsync: jest.fn(), watchHeadingAsync: jest.fn() }));
jest.mock('expo-notifications', () => ({ getPermissionsAsync: jest.fn(), requestPermissionsAsync: jest.fn(),
  getNotificationChannelAsync: jest.fn(), AndroidImportance: { NONE: 2 } }));
jest.mock('@/adapters/geofence', () => ({ configureNearby: jest.fn(), refreshRegistration: jest.fn(),
  registrationStatus: () => '꺼짐', subscribeStatus: () => () => {} }));
jest.mock('@/adapters/notifications', () => ({ ensureChannel: jest.fn(), closeVisitAlert: jest.fn() }));
jest.mock('@/storage/proximity', () => ({ readPreferences: jest.fn(), writeDisplay: jest.fn(), hasActiveSession: jest.fn(), readVisit: jest.fn() }));
jest.mock('@/storage/tracePreference', () => ({ writeTracePreference: jest.fn() }));
jest.mock('@/adapters/member', () => {
  class MemberError extends Error {
    constructor(kind) {
      super(kind);
      this.kind = kind;
    }
  }
  return {
    MemberError,
    memberStatus: jest.fn(async () => 'not_member'),
    joinMember: jest.fn(async () => ({
      nickname: '레인', status: 'active', joinedAt: new Date(2026, 11, 15, 12).getTime(), month: '2026-12', used: 0, monthlyLimit: 30,
    })),
    fetchMember: jest.fn(),
    renameMember: jest.fn(),
    leaveMember: jest.fn(async () => undefined),
  };
});
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));
jest.mock('@/storage/useSaved', () => ({ useSaved: jest.fn() }));

const grant = { granted: true, canAskAgain: true, status: 'granted', android: {accuracy: 'fine'} };
const denied = { granted: false, canAskAgain: true, status: 'denied' };
const originalState = AppState.currentState;
let root;
const button = label => root.container.queryAll(n => n.props.accessibilityLabel === label && n.props.onClick)[0];
const text = value => root.container.queryAll(n => n.children.includes(value));
const click = label => act(async () => button(label).props.onClick());
const render = Component => act(async () => root.render(<Component />));
beforeEach(() => {
  jest.clearAllMocks();
  Storage.getItemAsync.mockResolvedValue(null);
  root = createRoot();
  AppState.currentState = 'active';
  useIsFocused.mockReturnValue(true);
  useLocalSearchParams.mockReturnValue({ id: 'SS1' });
  Location.getForegroundPermissionsAsync.mockResolvedValue(grant);
  Location.hasServicesEnabledAsync.mockResolvedValue(true);
  Location.getBackgroundPermissionsAsync.mockResolvedValue(denied);
  Location.getLastKnownPositionAsync.mockResolvedValue(null);
  Location.watchPositionAsync.mockResolvedValue({ remove: jest.fn() });
  Location.watchHeadingAsync.mockResolvedValue({ remove: jest.fn() });
  Notifications.getPermissionsAsync.mockResolvedValue(denied);
  Notifications.getNotificationChannelAsync.mockResolvedValue(null);
  readPreferences.mockResolvedValue({ near_enabled: 0, radius_m: 1000, trace_enabled: 0, private_notification: 1 });
  readVisit.mockResolvedValue({ visit_seq: 3, occupancy: 'inside', updated_at_utc_ms: 10000 });
  hasActiveSession.mockResolvedValue(false);
  useSaved.mockReturnValue({ tripId: null });
});
afterEach(async () => { await act(async () => root.unmount()); AppState.currentState = originalState; jest.restoreAllMocks(); });

it('does not prompt on launch or resume after denial and exposes system settings only for a blocked request', async () => {
  const changes = jest.spyOn(AppState, 'addEventListener');
  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  Location.getForegroundPermissionsAsync.mockResolvedValue(denied);
  await render(Permissions);
  expect(button('기기 설정 열기')).toBeUndefined();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  await click('앱 사용 중 위치 허용');
  Location.getForegroundPermissionsAsync.mockResolvedValue({ ...denied, canAskAgain: false });
  await act(async () => changes.mock.calls.find(([event]) => event === 'change')[1]('active'));
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  await click('기기 설정 열기');
  expect(settings).toHaveBeenCalledTimes(1);
  await click('둘러보기');
  expect(router.replace).toHaveBeenCalledWith('/explore');
  // Opened from a screen (home card, W04, settings): go back instead of stacking another tab navigator.
  router.canGoBack.mockReturnValueOnce(true);
  await click('둘러보기');
  expect(router.back).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledTimes(1);
});
it('asks for notifications before always-location, only after opting in with a radius', async () => {
  useLocalSearchParams.mockReturnValue({ radius: '3000' });
  Notifications.requestPermissionsAsync.mockResolvedValueOnce(denied).mockResolvedValueOnce(grant);
  await render(Permissions);
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(text('위치는 이 기기 안에서만 계산하고, 앱이 서버로 보내지 않아요.')).toHaveLength(1);
  expect(button('앱 사용 중 위치 · 허용됨').props.accessibilityState.disabled).toBe(true);
  const hasPrimaryFill = label => StyleSheet.flatten(button(label).props.style)?.backgroundColor === color.shared;
  expect(hasPrimaryFill('근처 도착 알림 켜기')).toBe(true);
  expect(hasPrimaryFill('둘러보기')).toBe(false);
  await click('근처 도착 알림 켜기');
  expect(ensureChannel).toHaveBeenCalledTimes(1);
  expect(Location.requestBackgroundPermissionsAsync).not.toHaveBeenCalled();
  await click('근처 도착 알림 켜기');
  expect(Location.requestBackgroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(configureNearby).toHaveBeenCalledWith(true, 3000);
});
it('keeps trace and display changes independent and routes first-time enablement to G02', async () => {
  await render(Settings);
  expect(root.container.queryAll(node => node.props.accessibilityRole === 'switch')).toHaveLength(0);
  await click('500 m');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/permissions', params: { radius: '500' } });
  await click('정밀 궤적 보관, 꺼짐');
  expect(writeTracePreference).toHaveBeenCalledWith(true);
  await click('알림 내용 숨기기, 켜짐');
  expect(writeDisplay).toHaveBeenCalledWith('private_notification', false);
  expect(configureNearby).not.toHaveBeenCalled();
  await click('오프라인 자료·앱 정보');
  expect(router.push).toHaveBeenCalledWith('/sources');
});
it('lets the user pick quiet hours independently of the nearby alert radius', async () => {
  await render(Settings);
  expect(button('방해 금지 시간, 끔').props.accessibilityState.selected).toBe(true);
  await click('방해 금지 시간, 22:00–07:00');
  expect(Storage.setItemAsync).toHaveBeenCalledWith('nearby.quietHours', '22-07');
  expect(button('방해 금지 시간, 22:00–07:00').props.accessibilityState.selected).toBe(true);
  expect(configureNearby).not.toHaveBeenCalled();
});
it('prioritizes recovery for an active session and offers a list for an unknown venue', async () => {
  hasActiveSession.mockResolvedValue(true);
  await render(Venue);
  expect(button('와인딩 살펴보기')).toBeUndefined();
  await click('진행 중인 주행 확인');
  expect(router.replace).toHaveBeenCalledWith('/recovery');
  useLocalSearchParams.mockReturnValue({ id: 'missing' });
  await render(Venue);
  await click('돌아가기');
  expect(router.replace).toHaveBeenCalledWith('/nearby');
});
it('never implies an arrival from an old link without a fix or a visit', async () => {
  useLocalSearchParams.mockReturnValue({ id: 'KR-INJE', source: 'nearby' });
  readVisit.mockResolvedValueOnce(null);
  await render(Venue);
  expect(text('인제 스피디움')).toHaveLength(1);
  expect(text('현재 위치를 확인하지 못했어요.')).toHaveLength(1);
  expect(text('방문 시각 없음')).toHaveLength(1);
  expect(text('알림을 감지한 뒤 위치가 달라졌을 수 있어요.')).toHaveLength(1);
  expect(button('출입구 방향')).toBeDefined();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
});

it('opens the Inje venue from a nearby notification without starting a session', async () => {
  useLocalSearchParams.mockReturnValue({ id: 'KR-INJE', source: 'nearby' });
  await render(Venue);
  await click('서킷 살펴보기');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/circuit/[id]', params: { id: 'KR-INJE' } });
  expect(router.push).toHaveBeenCalledTimes(1);
});

it('opens details and closes only the displayed visit', async () => {
  await render(Venue);
  await click('와인딩 살펴보기');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]', params: { id: 'SS1' } });
  await click('이번 방문 알림 닫기');
  expect(closeVisitAlert).toHaveBeenCalledWith('SS1', 3);
  expect(router.replace).toHaveBeenCalledWith('/nearby');
});
it.each([
  [{ ...denied, canAskAgain: false }, true, '기기 설정에서 위치 권한을 허용하세요.'],
  [grant, false, '기기 위치가 꺼져 있어요.'],
])('announces the guide location error and keeps the screen awake only while focused', async (permission, services, message) => {
  Location.getForegroundPermissionsAsync.mockResolvedValue(permission);
  Location.hasServicesEnabledAsync.mockResolvedValue(services);
  useIsFocused.mockReturnValue(false);
  await render(Guide);
  expect(useKeepAwake).not.toHaveBeenCalled();
  useIsFocused.mockReturnValue(true);
  await render(Guide);
  expect(useKeepAwake).toHaveBeenCalled();
  expect(text(message)[0]?.props.accessibilityLiveRegion).toBe('polite');
  expect(text('신호 대기')).toHaveLength(0);
  expect(button('기록 준비')).toBeUndefined();
});

it('waits for a real fresh fix, rotates by relative bearing, and exposes ready only on arrival', async () => {
  await render(Guide);
  expect(button('기록 준비')).toBeUndefined();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  const point = getWindingCourse('SS1').entry;
  const receive = Location.watchPositionAsync.mock.calls[0][1];
  const fix = (offset, mocked = false) => ({
    timestamp: Date.now(), coords: { latitude: point.lat, longitude: point.lon - offset, accuracy: 5 }, mocked,
  });
  await act(async () => receive(fix(0, true)));
  expect(button('기록 준비')).toBeUndefined();
  await act(async () => receive(fix(0.01)));
  expect(button('기록 준비')).toBeUndefined();
  await act(async () => Location.watchHeadingAsync.mock.calls[0][0]({ accuracy: 3, trueHeading: 90, magHeading: 90 }));
  const arrow = root.container.queryAll(node => node.props.accessibilityLabel === '진입점 방향은 동쪽')[0];
  expect(arrow.props.maxFontSizeMultiplier).toBe(1);
  const rotation = parseFloat(StyleSheet.flatten(arrow.props.style).transform[0].rotate);
  expect(Math.min(rotation, 360 - rotation)).toBeLessThan(0.01);
  await act(async () => receive(fix(0)));
  await click('기록 준비');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]/ready', params: { id: 'SS1', direction: 'AB' } });
});

// About 0.5 km north-west of the Misiryeong old road entry (38.21975, 128.407737).
const nearMisiryeong = { coords: { latitude: 38.2232, longitude: 128.4035 }, mocked: false };
const remount = () => act(async () => { root.unmount(); root = createRoot(); });
const label = prefix => root.container.queryAll(n => typeof n.props.accessibilityLabel === 'string'
  && n.props.accessibilityLabel.startsWith(prefix))[0];

it('keeps weather auto-check off by default and saves both choices across remounts', async () => {
  const key = 'road.autoCheck';
  const setting = '브리핑을 열 때 날씨 자동 확인';
  const values = new Map();
  Storage.getItemAsync.mockImplementation(async name => values.get(name) ?? null);
  Storage.setItemAsync.mockImplementationOnce(async (name, value) => values.set(name, value))
    .mockImplementationOnce(async (name, value) => values.set(name, value));
  await render(Settings);
  expect(text('도로 정보')).toHaveLength(1);
  expect(text('켜면 와인딩 브리핑을 열 때 코스 진입점 좌표로 날씨를 받아요. 내 위치는 보내지 않아요.')).toHaveLength(1);
  expect(button(`${setting}, 꺼짐`).props.accessibilityState.selected).toBe(false);
  await click(`${setting}, 꺼짐`);
  expect(Storage.setItemAsync).toHaveBeenCalledWith(key, 'true');
  await remount();
  await render(Settings);
  expect(button(`${setting}, 켜짐`).props.accessibilityState.selected).toBe(true);
  await click(`${setting}, 켜짐`);
  expect(Storage.setItemAsync).toHaveBeenCalledWith(key, 'false');
  await remount();
  await render(Settings);
  expect(button(`${setting}, 꺼짐`).props.accessibilityState.selected).toBe(false);
});

it('joins with an invite code and a nickname, then shows the member and leaves only after confirming', async () => {
  await render(Settings);
  expect(text('내 기기 자료')).toHaveLength(1);
  expect(text('선택적 교통 서비스')).toHaveLength(1);
  const field = label => root.container.queryAll(n => n.props.accessibilityLabel === label && n.props.onChangeText)[0];
  expect(button('초대 코드를 넣어 주세요')).toBeDefined();
  await act(async () => field('초대 코드').props.onChangeText('ABCD-EFGH-JKMN-PQRS'));
  await act(async () => field('닉네임, 기기 교체 코드면 비워도 돼요').props.onChangeText('레인'));
  await click('초대 코드로 가입');
  expect(joinMember).toHaveBeenCalledWith('ABCD-EFGH-JKMN-PQRS', '레인');
  expect(text('가입 2026.12.15 · 이번 달 실시간 조회 0/30회')).toHaveLength(1);
  expect(field('초대 코드')).toBeUndefined();
  await click('회원 탈퇴');
  expect(leaveMember).not.toHaveBeenCalled();
  expect(text('탈퇴하면 서버의 회원 정보와 조회 수, 게시판에 올린 코스와 신고를 지워요. 다시 쓰려면 새 초대 코드가 필요해요.')).toHaveLength(1);
  expect(text('이 기기의 드라이버 카드와 차량, 일지는 그대로 남아요.')).toHaveLength(1);
  await click('탈퇴 확정');
  expect(leaveMember).toHaveBeenCalledTimes(1);
  expect(field('초대 코드')).toBeDefined();
});

it('shows the straight-line distance and direction to the entry, the course and a sun line on G07', async () => {
  Location.getLastKnownPositionAsync.mockResolvedValue(nearMisiryeong);
  await render(Venue);
  expect(text('고성 쪽으로 내려가면 울산바위 옆모습이 보여요.')).not.toHaveLength(0);
  expect(text('진입점까지 직선')).not.toHaveLength(0);
  expect(text('533 m · 남동쪽')).not.toHaveLength(0);
  expect(text('강원 인제·고성 · 11.8 km')).not.toHaveLength(0);
  expect(text('SUN')).not.toHaveLength(0);
  Location.getLastKnownPositionAsync.mockResolvedValue(null);
  await remount();
  await render(Venue);
  expect(text('— · 위치 없음')).not.toHaveLength(0);
  // Only a recent fix counts: the read asks for one no older than 10 minutes.
  expect(Location.getLastKnownPositionAsync).toHaveBeenLastCalledWith({ maxAge: 600000 });
  Location.hasServicesEnabledAsync.mockResolvedValue(false);
  Location.getLastKnownPositionAsync.mockResolvedValue(nearMisiryeong);
  await remount();
  await render(Venue);
  expect(text('— · 위치 없음')).not.toHaveLength(0);
});

it('says the visit time could not be read when storage fails on G07', async () => {
  readVisit.mockRejectedValue(new Error('locked'));
  await render(Venue);
  expect(text('확인 불가')).not.toHaveLength(0);
});

it('offers today’s pass and, only while nearby alerts are off, a card that opens G02', async () => {
  Location.getLastKnownPositionAsync.mockResolvedValue(nearMisiryeong);
  await render(Explore);
  expect(label('오늘의 고갯길, 미시령 옛길').props.accessibilityLabel).toMatch(/가까운 고갯길 · 499 m, .+/);
  await click('알림 켜기');
  expect(router.push).toHaveBeenCalledWith('/permissions');
  await act(async () => label('오늘의 고갯길').props.onClick());
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]', params: { id: 'SS1' } });

  readPreferences.mockResolvedValue({ near_enabled: 1, radius_m: 1000, trace_enabled: 0, private_notification: 1 });
  Location.getLastKnownPositionAsync.mockResolvedValue(null);
  await remount();
  await render(Explore);
  expect(button('알림 켜기')).toBeUndefined();
  expect(label('오늘의 고갯길')).toBeUndefined();
});

it('lets G02 show the course name in alerts without changing the hidden default', async () => {
  await render(Permissions);
  expect(button('알림에 코스 이름 보이기, 꺼짐')).toBeTruthy();
  await click('알림에 코스 이름 보이기, 꺼짐');
  expect(writeDisplay).toHaveBeenCalledWith('private_notification', false);
});
