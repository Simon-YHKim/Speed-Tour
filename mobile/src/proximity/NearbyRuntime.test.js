import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { router, usePathname } from 'expo-router';
import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import { currentBanner, deliver, setBanner } from '@/adapters/notifications';
import { minTarget } from '@/theme';
import { NearbyRuntime } from './NearbyRuntime';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() }, usePathname: jest.fn(), useRootNavigationState: () => ({ key: 'root' }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24 }) }));
jest.mock('@/adapters/geofence', () => ({ startNearbyLifecycle: () => () => {} }));
jest.mock('expo-notifications', () => ({ setNotificationHandler: jest.fn(), getLastNotificationResponse: () => null,
  addNotificationResponseReceivedListener: () => ({ remove() {} }) }));

const visit = { id: 'SS1', identifier: 'near/SS1/1', delivery: 'in_app' };
let root;
const render = () => act(async () => root.render(<NearbyRuntime />));
const button = label => root.container.queryAll(node => node.props.accessibilityLabel === label && node.props.onClick)[0];
const hasBanner = () => root.container.queryAll(node => node.props.accessibilityLiveRegion === 'polite').length > 0;

beforeEach(() => {
  jest.clearAllMocks();
  usePathname.mockReturnValue('/nearby');
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  setBanner(null);
  jest.useRealTimers();
});

it('keeps the current visit visible after eight seconds and until the user closes it', async () => {
  jest.useFakeTimers();
  await render();
  await act(async () => deliver(visit));
  await act(async () => jest.advanceTimersByTime(60_000));
  expect(currentBanner()?.identifier).toBe(visit.identifier);
  // A newer visit replaces a banner left over from a course the user drove past (Gemini Hydrogen review).
  await act(async () => deliver({ ...visit, id: 'JP01', identifier: 'near/JP01/1' }));
  expect(currentBanner()?.identifier).toBe('near/JP01/1');
  const close = button('닫기');
  expect(StyleSheet.flatten(close.props.style)).toMatchObject({ minWidth: minTarget, minHeight: minTarget });
  await act(async () => close.props.onClick());
  expect(hasBanner()).toBe(false);
  expect(router.push).not.toHaveBeenCalled();
});

it('hides the banner on the drive HUD, then opens only the nearby course card and clears the banner', async () => {
  usePathname.mockReturnValue('/drive');
  await render();
  await act(async () => deliver(visit));
  expect(hasBanner()).toBe(false);
  usePathname.mockReturnValue('/nearby');
  await render();
  expect(hasBanner()).toBe(true);
  const open = root.container.queryAll(node => node.props.accessibilityRole === 'button' && node.props.onClick
    && node.props.accessibilityLabel !== '닫기')[0];
  await act(async () => open.props.onClick());
  expect(router.push.mock.calls).toEqual([[{ pathname: '/venue/[id]', params: { id: 'SS1', source: 'nearby' } }]]);
  expect(hasBanner()).toBe(false);
});
