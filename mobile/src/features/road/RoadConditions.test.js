import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { useLocalSearchParams } from 'expo-router';
import { Storage } from 'expo-sqlite/kv-store';
import { act } from 'react';
import { Linking } from 'react-native';
import { createRoot } from 'test-renderer';

import { fetchCourseWeather, WeatherError } from '@/adapters/weather';
import Sources from '@/app/sources';
import Briefing from '@/app/winding/[id]/briefing';
import { getCourseRoad } from '@/data/road';
import * as catalog from '@/winding/catalog';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: jest.fn() }, useLocalSearchParams: jest.fn(),
  useFocusEffect: effect => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn() } }));
jest.mock('@/adapters/weather', () => ({ ...jest.requireActual('@/adapters/weather'), fetchCourseWeather: jest.fn() }));
jest.mock('@/ads/AdSlot', () => ({ AdSlot: () => null }));
jest.mock('@/data/road', () => ({ getCourseRoad: jest.fn() }));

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
  expect(fetchCourseWeather).not.toHaveBeenCalled();
});
