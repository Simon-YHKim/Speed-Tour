import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { useLocalSearchParams } from 'expo-router';
import { Storage } from 'expo-sqlite/kv-store';
import { act } from 'react';
import { Linking } from 'react-native';
import { createRoot } from 'test-renderer';

import { fetchLinkSpeeds, TrafficError } from '@/adapters/traffic';
import { fetchCourseWeather, WeatherError } from '@/adapters/weather';
import Sources from '@/app/sources';
import Briefing from '@/app/winding/[id]/briefing';
import { getCourseRoad } from '@/data/road';
import * as catalog from '@/winding/catalog';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: jest.fn() }, useLocalSearchParams: jest.fn(),
  useFocusEffect: effect => jest.requireActual('react').useEffect(() => {
    mockFocus.set(effect, effect());
    return () => { mockFocus.get(effect)?.(); mockFocus.delete(effect); };
  }, [effect]),
}));
/** Each focus effect with the cleanup of its latest run. */
const mockFocus = new Map();
/** Leaving the screen and coming back (from Settings, say): blur cleanups run, then the focus effects again. */
const refocus = () => act(async () => {
  [...mockFocus].forEach(([effect, cleanup]) => { cleanup?.(); mockFocus.set(effect, effect()); });
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn() } }));
jest.mock('@/adapters/weather', () => ({ ...jest.requireActual('@/adapters/weather'), fetchCourseWeather: jest.fn() }));
jest.mock('@/ads/AdSlot', () => ({ AdSlot: () => null }));
jest.mock('@/data/road', () => ({ getCourseRoad: jest.fn() }));
jest.mock('@/adapters/traffic', () => ({ ...jest.requireActual('@/adapters/traffic'), fetchLinkSpeeds: jest.fn() }));

const course = catalog.findCourse('SS1');
const weather = {
  forecastAt: '2026-12-08T01:00:00Z', updatedAt: new Date(2026, 11, 8, 10, 15).toISOString(),
  airTemperatureC: 4, precipitationMm: 1, precipitationHours: 1, symbol: 'rain',
};
const id = course.id;
let root;
const render = element => act(async () => root.render(element));
const text = value => root.container.queryAll(node => node.children.includes(value));
const button = label => root.container.queryAll(node => node.props.accessibilityLabel === label && node.props.onClick)[0];
const press = label => act(async () => button(label).props.onClick());

beforeEach(() => {
  root = createRoot();
  Storage.getItemAsync.mockReset().mockResolvedValue(null);
  useLocalSearchParams.mockReset().mockReturnValue({ id });
  fetchCourseWeather.mockReset().mockResolvedValue(weather);
  fetchLinkSpeeds.mockReset().mockResolvedValue([]);
  getCourseRoad.mockReset().mockReturnValue({ coverage: 1, links: [
    { from: 0, to: 0.5, maxKmh: 60, linkId: 'a' }, { from: 0.5, to: 1, maxKmh: 80, linkId: 'b' },
  ] });
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.restoreAllMocks();
});

test('default off keeps the speed limits visible and fetches only on tap, through loading and ready', async () => {
  let resolveWeather;
  fetchCourseWeather.mockReturnValueOnce(new Promise(resolve => { resolveWeather = resolve; }));
  await render(<Briefing />);
  expect(text('도로 상황')).toHaveLength(1);
  expect(text('제한속도(자료)')).toHaveLength(1);
  expect(text('60–80 km/h')).toHaveLength(1);
  expect(text('코스 진입점 좌표만 보내요. 내 위치는 보내지 않아요.')).toHaveLength(1);
  expect(fetchCourseWeather).not.toHaveBeenCalled();
  await press('날씨 확인');
  expect(fetchCourseWeather).toHaveBeenCalledWith({ lat: course.entry.lat, lon: course.entry.lon });
  expect(text('날씨를 받는 중…')).toHaveLength(1);
  expect(button('날씨 확인')).toBeUndefined();
  await act(async () => resolveWeather(weather));
  expect(text('비 예보 · 노면이 젖어 있을 수 있어요')).toHaveLength(1);
  expect(text('기온 4°C (지상 2 m 예보)')).toHaveLength(1);
  expect(text('예보 10:15 발표')).toHaveLength(1);
  expect(text('Based on data from MET Norway (CC BY 4.0)')).toHaveLength(1);
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  const [credit] = root.container.queryAll(node => node.props.accessibilityRole === 'link');
  await act(async () => credit.props.onClick());
  expect(openURL).toHaveBeenCalledWith('https://creativecommons.org/licenses/by/4.0/');
});

test('keeps the speed limits available on an error and retries when requested', async () => {
  fetchCourseWeather.mockRejectedValueOnce(new WeatherError('offline'));
  await render(<Briefing />);
  await press('날씨 확인');
  expect(text('날씨를 받지 못했어요. 네트워크를 확인해 주세요.')).toHaveLength(1);
  expect(text('60–80 km/h')).toHaveLength(1);
  await press('날씨 다시 확인');
  expect(fetchCourseWeather).toHaveBeenCalledTimes(2);
  expect(text('기온 4°C (지상 2 m 예보)')).toHaveLength(1);
});

test('auto-checks on open only when enabled and uses the selected direction’s entry point', async () => {
  Storage.getItemAsync.mockResolvedValue('true');
  jest.spyOn(catalog, 'findCourse').mockReturnValue({ ...course, reverseAllowed: true });
  useLocalSearchParams.mockReturnValue({ id, direction: 'BA' });
  await render(<Briefing />);
  expect(Storage.getItemAsync).toHaveBeenCalledWith('road.autoCheck');
  expect(fetchCourseWeather.mock.calls).toEqual([[{ lat: course.exit.lat, lon: course.exit.lon }]]);
  expect(text('기온 4°C (지상 2 m 예보)')).toHaveLength(1);
  await render(<Briefing />);
  expect(fetchCourseWeather).toHaveBeenCalledTimes(1);
});

test('uses the first route coordinate when the selected direction has no entry', async () => {
  jest.spyOn(catalog, 'findCourse').mockReturnValue({ ...course, entry: null });
  await render(<Briefing />);
  await press('날씨 확인');
  expect(fetchCourseWeather).toHaveBeenCalledWith(course.route[0]);
});

test('hides weather when all coordinates are missing, even with auto-check enabled', async () => {
  Storage.getItemAsync.mockResolvedValue('true');
  jest.spyOn(catalog, 'findCourse').mockReturnValue({ ...course, entry: null, exit: null, route: [] });
  getCourseRoad.mockReturnValue(null);
  await render(<Briefing />);
  expect(text('제한속도(자료)')).toHaveLength(1);
  expect(text('자료 없음')).toHaveLength(1);
  expect(button('날씨 확인')).toBeUndefined();
  expect(Storage.getItemAsync).not.toHaveBeenCalled();
  expect(fetchCourseWeather).not.toHaveBeenCalled();
});

test('opens the MET Norway attribution from G14 without requesting weather', async () => {
  await render(<Sources />);
  await press('날씨 자료 출처');
  expect(text('MET Norway Locationforecast')).toHaveLength(1);
  expect(text('도로 상황의 날씨')).toHaveLength(1);
  expect(text('CC BY 4.0 · NLOD 2.0')).toHaveLength(1);
  expect(text('Based on data from MET Norway')).toHaveLength(1);
  await press('도로 자료 출처');
  expect(text('국가교통정보센터 실시간 교통소통정보')).toHaveLength(1);
  expect(text('교통 회원이 직접 조회한 시점의 자료예요. 수집 시각은 브리핑에서 확인하세요.')).toHaveLength(1);
  expect(fetchCourseWeather).not.toHaveBeenCalled();
});

test('traffic is asked for only on tap and reads only the course links', async () => {
  const { router } = jest.requireMock('expo-router');
  await render(<Briefing />);
  expect(fetchLinkSpeeds).not.toHaveBeenCalled();
  expect(text('설정 → 회원에서 초대 코드로 가입하면 교통을 볼 수 있어요.')).toHaveLength(0);
  expect(text('교통 회원 전용')).toHaveLength(0);
  fetchLinkSpeeds.mockResolvedValueOnce([
    { linkId: 'a', speedKmh: 20, createdAt: '20261208103500' },
    { linkId: 'b', speedKmh: 30, createdAt: '20261208103000' },
    { linkId: 'elsewhere', speedKmh: 5, createdAt: null },
  ]);
  await press('교통 확인');
  expect(fetchLinkSpeeds).toHaveBeenCalledWith(course.id);
  expect(text('정체 · 평균 25 km/h')).toHaveLength(1);
  expect(text('코스 구간 100%에 실시간 정보 · 10:35 기준')).toHaveLength(1);
  expect(text('자료: 국가교통정보센터 실시간 교통소통정보')).toHaveLength(1);

  await render(<Briefing key="again" />);
  fetchLinkSpeeds.mockRejectedValueOnce(new TrafficError('not_registered'));
  await press('교통 확인');
  expect(text('설정 → 회원에서 초대 코드로 가입하면 교통을 볼 수 있어요.')).toHaveLength(1);
  expect(text('가입 없이도 탐색과 일지 기록을 계속할 수 있어요.')).toHaveLength(1);
  await press('설정 열기');
  expect(router.push).toHaveBeenCalledWith('/settings');
});

test('traffic shows the whole-course share for a partially matched course', async () => {
  const jinburyeong = catalog.findCourse('SS3');
  const road = jest.requireActual('@/data/road').getCourseRoad(jinburyeong.id);
  useLocalSearchParams.mockReturnValue({ id: jinburyeong.id });
  getCourseRoad.mockReturnValue(road);
  fetchLinkSpeeds.mockResolvedValue(road.links.map(({ linkId }) => ({ linkId, speedKmh: 50, createdAt: null })));

  await render(<Briefing />);
  await press('교통 확인');
  expect(text('코스 구간 76%에 실시간 정보')).toHaveLength(1);
});

test('traffic explains a missing reading, the relay and member limits, a suspension and a failed service', async () => {
  await render(<Briefing />);
  fetchLinkSpeeds.mockResolvedValueOnce([{ linkId: 'other', speedKmh: 50, createdAt: null }]);
  await press('교통 확인');
  expect(text('이 코스 구간의 실시간 교통 정보가 없어요.')).toHaveLength(1);

  await render(<Briefing key="quota" />);
  fetchLinkSpeeds.mockRejectedValueOnce(new TrafficError('quota'));
  await press('교통 확인');
  expect(text('이번 달 전체 교통 정보 조회 한도를 다 썼어요.')).toHaveLength(1);
  expect(button('교통 다시 확인')).toBeUndefined();

  await render(<Briefing key="member-quota" />);
  fetchLinkSpeeds.mockRejectedValueOnce(new TrafficError('member_quota'));
  await press('교통 확인');
  expect(text('이번 달 내 실시간 조회 한도를 다 썼어요. 5분 안에 다른 회원이 본 코스는 볼 수 있어요.')).toHaveLength(1);
  expect(button('교통 다시 확인')).toBeDefined();

  await render(<Briefing key="suspended" />);
  fetchLinkSpeeds.mockRejectedValueOnce(new TrafficError('suspended'));
  await press('교통 확인');
  expect(text('관리자가 이 계정의 실시간 교통 이용을 멈췄어요.')).toHaveLength(1);
  expect(button('교통 다시 확인')).toBeUndefined();

  await render(<Briefing key="rejected" />);
  fetchLinkSpeeds.mockRejectedValueOnce(new TrafficError('upstream'));
  await press('교통 확인');
  expect(text('교통 정보 서비스에 연결할 수 없어요.')).toHaveLength(1);
  expect(button('교통 다시 확인')).toBeDefined();
});

test('a course without road links shows no traffic block', async () => {
  getCourseRoad.mockReturnValue(null);
  await render(<Briefing />);
  expect(button('교통 확인')).toBeUndefined();
  expect(text('자료 없음')).toHaveLength(1);
});

test('turning auto-check on in Settings applies when the briefing comes back into focus', async () => {
  await render(<Briefing />);
  expect(fetchCourseWeather).not.toHaveBeenCalled();
  Storage.getItemAsync.mockResolvedValue('true');
  await refocus();
  expect(fetchCourseWeather).toHaveBeenCalledTimes(1);
  await refocus();
  expect(fetchCourseWeather).toHaveBeenCalledTimes(1);
});

test('leaving the app mid-request offers the button again instead of a network error', async () => {
  Storage.getItemAsync.mockResolvedValue('true');
  fetchCourseWeather.mockRejectedValueOnce(new WeatherError('paused'));
  await render(<Briefing />);
  expect(text('날씨를 받지 못했어요. 네트워크를 확인해 주세요.')).toHaveLength(0);
  expect(button('날씨 확인')).toBeDefined();
  await refocus();
  expect(fetchCourseWeather).toHaveBeenCalledTimes(2);
  expect(text('비 예보 · 노면이 젖어 있을 수 있어요')).toHaveLength(1);
});

test('opens the sources for the briefing directly without contacting weather or traffic services', async () => {
  useLocalSearchParams.mockReturnValue({ section: 'road' });
  await render(<Sources />);
  expect(text('MET Norway Locationforecast')).toHaveLength(1);
  expect(text('국가교통정보센터 실시간 교통소통정보')).toHaveLength(1);
  expect(fetchCourseWeather).not.toHaveBeenCalled();
});
