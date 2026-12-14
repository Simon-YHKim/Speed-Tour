import * as Location from 'expo-location';
import { router } from 'expo-router';
import { act } from 'react';
import { createRoot } from 'test-renderer';

import Explore from '@/app/(tabs)/explore';
import Nearby from '@/app/nearby';

const mockRedirect = jest.fn();
jest.mock('expo-router', () => ({
  Redirect: (props: unknown) => { mockRedirect(props); return null; },
  router: { push: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: () => ({ type: 'winding', view: 'list' }),
  useFocusEffect: (effect: () => () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 }, PermissionStatus: { GRANTED: 'granted' },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: false, status: 'denied' })),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(async () => true),
  watchPositionAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('@/storage/useSaved', () => ({ useSaved: () => ({ savedIds: new Set(), tripId: null, canEdit: true }) }));
jest.mock('@/sun/useSun', () => ({ useSun: () => null }));
jest.mock('./OfflineMapData', () => ({ OfflineMapData: () => null }));

it('redirects the old nearby route without mounting its own map or prompting for permission', async () => {
  const root = createRoot();
  try {
    await act(async () => root.render(<Nearby />));
    expect(mockRedirect).toHaveBeenCalledWith({ href: { pathname: '/explore', params: { type: 'winding', view: 'list' } } });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  } finally { await act(async () => root.unmount()); }
});

it('keeps a manual route to the same course from list and map after a watch error', async () => {
  const root = createRoot();
  const press = async (label: string) => {
    const [b] = root.container.queryAll(n => n.props.accessibilityLabel?.startsWith(label) && n.props.onClick);
    expect(b).toBeDefined();
    await act(async () => b.props.onClick());
  };
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
    granted: true, canAskAgain: true, expires: 'never', status: Location.PermissionStatus.GRANTED,
  });
  jest.mocked(Location.watchPositionAsync).mockRejectedValueOnce(new Error('No fix'));
  try {
    await act(async () => root.render(<Explore />));
    expect(root.container.queryAll(n => n.children.includes('위치 권한이 꺼져 있어요. 지역 탐색은 계속할 수 있어요.'))).toHaveLength(1);
    await press('현재 위치 사용');
    expect(root.container.queryAll(n => n.children.includes('위치를 확인할 수 없어요. 지역을 선택할 수 있어요.'))).toHaveLength(1);
    await press('선택한 지역 둘러보기');
    await press('미시령 옛길, 와인딩');
    await press('확대');
    const [svg] = root.container.queryAll(n => n.type.startsWith('RNSVGSvgView'));
    await act(async () => svg.parent!.props.onLayout({ nativeEvent: { layout: { width: 480, height: 390 } } }));
    await press('미시령 옛길, 와인딩');
    await press('미시령 옛길 상세 보기');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]', params: { id: 'SS1' } });
    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  } finally { await act(async () => root.unmount()); }
});
