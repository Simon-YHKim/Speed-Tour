import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { router, useLocalSearchParams } from 'expo-router';
import { act } from 'react';
import { createRoot } from 'test-renderer';

import { useSaved } from '@/storage/useSaved';
import Explore from '@/app/(tabs)/explore';
import Circuit from '@/app/circuit/[id]';
import { useNearbyLocation } from './useNearbyLocation';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), canGoBack: () => false, setParams: jest.fn(), navigate: jest.fn(), push: jest.fn() }, useLocalSearchParams: jest.fn(),
  useFocusEffect: effect => jest.requireActual('react').useEffect(effect, [effect]) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('./useNearbyLocation', () => ({ useNearbyLocation: jest.fn() }));
jest.mock('@/storage/useSaved', () => ({ useSaved: jest.fn() }));
jest.mock('@/sun/useSun', () => ({ useSun: () => null }));
jest.mock('./OfflineMapData', () => ({ OfflineMapData: () => null }));

let root;
const find = jest.fn(), stop = jest.fn();
const text = value => root.container.queryAll(node => node.children.includes(value));
const button = value => root.container.queryAll(node => node.props.accessibilityLabel?.startsWith(value) && node.props.onClick)[0];
const press = value => act(async () => button(value).props.onClick());
beforeEach(() => {
  root = createRoot();
  jest.clearAllMocks();
  useLocalSearchParams.mockReturnValue({});
  useSaved.mockReturnValue({ tripId: null, savedIds: new Set(), canEdit: true, save: jest.fn() });
});
afterEach(() => act(async () => root.unmount()));

it('opens the map with a manual-region path when there is no location fix', async () => {
  useNearbyLocation.mockReturnValue({ fix: null, find, stop });
  await act(async () => root.render(<Explore />));
  expect(text('어디를 둘러볼까요')).toHaveLength(1);
  expect(find).not.toHaveBeenCalled();
  await press('지역 선택');
  await press('인제 스피디움, 서킷');
  expect(stop).toHaveBeenCalledTimes(1);
  expect(text('인제 스피디움 기준')).toHaveLength(1);
  await press('주변 목록');
  await press('인제 스피디움, 서킷');
  expect(router.push).not.toHaveBeenCalled();
  await press('서킷 살펴보기');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/circuit/[id]', params: { id: 'KR-INJE' } });
});

it('lets a driver preview a Korean pass directly without granting location access', async () => {
  useNearbyLocation.mockReturnValue({ fix: null, find, stop });
  await act(async () => root.render(<Explore />));
  await press('미시령 옛길 기준으로 보기');
  await press('선택한 지역 둘러보기');
  expect(find).not.toHaveBeenCalled();
  expect(text('미시령 옛길 기준')).toHaveLength(1);
  expect(text('A → B · 편도')).toHaveLength(1);
  expect(text('0 m')).toHaveLength(0);
  await press('코스 브리핑');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]/briefing', params: { id: 'SS1', direction: 'AB' } });
});

it('opens ordinary winding details from the live-location list', async () => {
  useNearbyLocation.mockReturnValue({ fix: { coords: { latitude: 38.21975, longitude: 128.407737 } }, find, stop });
  await act(async () => root.render(<Explore />));
  expect(text('현재 위치 기준')).toHaveLength(1);
  await press('주변 목록');
  await press('미시령 옛길, 와인딩');
  expect(router.push).not.toHaveBeenCalled();
  await press('미시령 옛길 상세 보기');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/winding/[id]', params: { id: 'SS1' } });
});

it('opens circuit details for the selected venue and provides a map home action', async () => {
  useLocalSearchParams.mockReturnValue({ id: 'KR-INJE' });
  await act(async () => root.render(<Circuit />));
  expect(text('인제 스피디움')).toHaveLength(1);
  await press('시설 정보와 출처');
  expect(text('자료상 출입 지점 · 메인게이트 · 차량 접근')).toHaveLength(1);
  await press('뒤로 가기');
  expect(router.replace).toHaveBeenCalledWith('/explore');
});

it('offers a one-tap briefing for the nearest pass without starting a trip', async () => {
  useNearbyLocation.mockReturnValue({ fix: { coords: { latitude: 38.21975, longitude: 128.407737 } }, find, stop });
  await act(async () => root.render(<Explore />));
  expect(text('오늘의 고갯길')).toHaveLength(1);
  await press('코스 브리핑');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]/briefing', params: { id: 'SS1', direction: 'AB' } });
});

it('honors the trip, then an explicit selection, then the active filter', async () => {
  const save = jest.fn();
  useSaved.mockReturnValue({ tripId: 'SS2', savedIds: new Set(), canEdit: true, save });
  useNearbyLocation.mockReturnValue({ fix: { coords: { latitude: 38.21975, longitude: 128.407737 } }, find, stop });
  await act(async () => root.render(<Explore />));
  expect(text('이번 목적지')).toHaveLength(1);
  await press('한계령 저장');
  expect(save).toHaveBeenCalledWith('SS2', true);
  await press('주변 목록');
  await press('미시령 옛길, 와인딩');
  await press('코스 브리핑');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/winding/[id]/briefing', params: { id: 'SS1', direction: 'AB' } });
  await press('서킷');
  expect(button('코스 브리핑')).toBeUndefined();
  await press('서킷 살펴보기');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/circuit/[id]', params: { id: 'KR-INJE' } });
});

it('does not recommend from placeholder coordinates or show false distances after a lost fix', async () => {
  useNearbyLocation.mockReturnValue({ fix: null, find, stop });
  await act(async () => root.render(<Explore />));
  expect(button('코스 브리핑')).toBeUndefined();
  expect(text('오늘의 고갯길')).toHaveLength(0);
});

it('opens the legacy list on a manual basis, filters by kind and keeps the radius while zooming', async () => {
  useLocalSearchParams.mockReturnValue({ type: 'winding', view: 'list' });
  useNearbyLocation.mockReturnValue({ fix: null, find, stop, message: '위치 권한이 필요해요.' });
  await act(async () => root.render(<Explore />));
  expect(text('위치 권한이 필요해요.')).toHaveLength(1);
  await press('선택한 지역 둘러보기');
  expect(button('인제 스피디움, 서킷')).toBeUndefined();
  await press('한계령, 와인딩');
  expect(button('한계령 상세 보기')).toBeDefined();
  await press('확대');
  expect(text('선택한 지역 · 반경 50 km')).toHaveLength(1);
  expect(button('와인딩').props.accessibilityState.selected).toBe(true);
  expect(find).not.toHaveBeenCalled();
});

it('removes expired distances even when the nearby list is open', async () => {
  useNearbyLocation.mockReturnValue({ fix: { coords: { latitude: 38.21975, longitude: 128.407737 } }, find, stop });
  await act(async () => root.render(<Explore />));
  await press('주변 목록');
  expect(button('미시령 옛길, 와인딩')).toBeDefined();
  useNearbyLocation.mockReturnValue({ fix: null, find, stop });
  await act(async () => root.render(<Explore />));
  expect(button('미시령 옛길, 와인딩')).toBeUndefined();
  expect(button('코스 브리핑')).toBeUndefined();
});

it('returns from the mode switcher to the same manual basis with the selected kind', async () => {
  useNearbyLocation.mockReturnValue({ fix: null, find, stop });
  await act(async () => root.render(<Explore />));
  await press('선택한 지역 둘러보기');
  useLocalSearchParams.mockReturnValue({ type: 'circuit', view: 'map' });
  await act(async () => root.render(<Explore />));
  expect(text('미시령 옛길 기준')).toHaveLength(1);
  expect(button('서킷').props.accessibilityState.selected).toBe(true);
  expect(button('서킷 살펴보기')).toBeDefined();
  expect(button('닫기')).toBeUndefined();
});
