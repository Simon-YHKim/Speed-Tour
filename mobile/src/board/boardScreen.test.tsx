import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { BoardError, boardCities, boardPosts, type BoardPost } from '@/adapters/board';
import BoardScreen from '@/app/board';
import { readLastCity } from './local';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/geo/useLastKnownPosition', () => ({ useLastKnownPosition: () => ({ lat: 37.5665, lon: 126.978 }) }));
jest.mock('./local', () => ({
  readLastCity: jest.fn(), saveLastCity: jest.fn(async () => undefined), readHiddenAuthors: jest.fn(async () => []),
}));
jest.mock('@/adapters/board', () => ({
  ...jest.requireActual('@/adapters/board'),
  boardPosts: jest.fn(), boardCities: jest.fn(),
}));

const post = (id: string, city: string): BoardPost => ({
  id, city, title: `${city} 코스`, note: '', points: [{ lat: 37.5, lon: 127 }, { lat: 37.51, lon: 127 }], distanceM: 1112,
  nickname: '드라이버', authorKey: 'a'.repeat(16), mine: false, createdAt: Date.UTC(2026, 11, 14),
});
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

let root: Root;
beforeEach(() => {
  root = createRoot();
  jest.mocked(boardCities).mockResolvedValue([{ city: '서울특별시', count: 1 }, { city: '부산광역시', count: 1 }]);
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.clearAllMocks();
});
const texts = () => root.container.queryAll(node => typeof node.props.children === 'string').map(node => node.props.children);
const byLabel = (label: string) => root.container.queryAll(node => node.props.accessibilityLabel === label && node.props.onClick)[0];

it('asks for a city instead of sending the nearest one when none was chosen', async () => {
  jest.mocked(readLastCity).mockResolvedValue(null);
  await act(async () => root.render(<BoardScreen />));
  expect(boardPosts).not.toHaveBeenCalled();
  expect(texts()).toContain('지역을 골라 주세요');
});

it('shows only the latest city when an earlier reply arrives late', async () => {
  jest.mocked(readLastCity).mockResolvedValue('서울특별시');
  const seoul = deferred<{ posts: BoardPost[]; next: string | null }>();
  jest.mocked(boardPosts).mockImplementation(city => city === '서울특별시' ? seoul.promise
    : Promise.resolve({ posts: [post('busan', city)], next: null }));
  await act(async () => root.render(<BoardScreen />));
  // The Seoul page is still loading when the driver picks Busan.
  await act(async () => byLabel('지역 바꾸기').props.onClick());
  await act(async () => byLabel('부산').props.onClick());
  await act(async () => byLabel('부산광역시').props.onClick());
  await act(async () => seoul.resolve({ posts: [post('seoul', '서울특별시')], next: null }));
  expect(texts()).toContain('부산광역시 코스');
  expect(texts()).not.toContain('서울특별시 코스');
});

it('clears what was read when membership is lost', async () => {
  jest.mocked(readLastCity).mockResolvedValue('서울특별시');
  jest.mocked(boardPosts).mockResolvedValueOnce({ posts: [post('seoul', '서울특별시')], next: 'more' })
    .mockRejectedValueOnce(new BoardError('suspended'));
  await act(async () => root.render(<BoardScreen />));
  expect(texts()).toContain('서울특별시 코스');
  await act(async () => byLabel('더 보기').props.onClick());
  expect(texts()).not.toContain('서울특별시 코스');
});
