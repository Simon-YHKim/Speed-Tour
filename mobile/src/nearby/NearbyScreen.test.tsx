import { router } from 'expo-router';
import { act } from 'react';
import { createRoot } from 'test-renderer';

import Nearby from '@/app/nearby';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
  useFocusEffect: (effect: () => () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

it('opens the same course from its real pin and its distance row, then follows the G04 actions', async () => {
  const root = createRoot();
  const buttons = (prefix: string) => root.container.queryAll(node =>
    node.props.accessibilityRole === 'button' && node.props.accessibilityLabel?.startsWith(prefix));
  async function press(prefix: string) {
    const [button] = buttons(prefix);
    expect(button).toBeDefined();
    await act(async () => button.props.onClick());
  }
  try {
    await act(async () => root.render(<Nearby />));
    await press('지역 선택');
    await press('강원 인제·고성, 미시령 옛길 진입점을 거리 기준점으로 선택');
    const [svg] = root.container.queryAll(node => node.type.startsWith('RNSVGSvgView'));
    await act(async () => svg.parent!.props.onLayout({ nativeEvent: { layout: { width: 340, height: 186 } } }));
    await press('미시령 옛길 진입점, 기준점과 같은 위치 0미터');
    await press('와인딩 방향');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]', params: { id: 'SS1' } });
    await press('미시령 옛길, 기준점과 같은 위치 0미터');
    expect(buttons('와인딩 방향')).toHaveLength(1);
    await press('와인딩 방향');
    await press('지역 선택');
    await press('도치기현, 닛시오 모미지 라인 진입점을 거리 기준점으로 선택');
    // JP09 passes near this center. Its surveyed line is present, both endpoints are unknown.
    expect(buttons('핫포가하라,')).toHaveLength(1);
    expect(buttons('핫포가하라 진입점')).toHaveLength(0);
    expect(buttons('핫포가하라 진출점')).toHaveLength(0);
    await press('저장한 코스');
    await press('홈');
    expect(router.navigate).toHaveBeenCalledWith('/saved');
    expect(router.navigate).toHaveBeenCalledWith('/explore');
  } finally {
    await act(async () => root.unmount());
  }
});
