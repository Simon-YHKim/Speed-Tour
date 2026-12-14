import { act, useEffect } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { router } from 'expo-router';

import { barHiddenOn, barTabFor, useBarHiddenByScreen, useHideBottomBar } from './barRoutes';
import { BottomBar } from './BottomBar';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn(), push: jest.fn(), dismissAll: jest.fn(), canDismiss: jest.fn() } }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@/kit', () => ({ kit: {} }));

let root: Root;
beforeEach(() => {
  root = createRoot();
  jest.clearAllMocks();
});
afterEach(async () => {
  await act(async () => root.unmount());
});

const tab = (label: string) => root.container.queryAll(n => n.props.accessibilityLabel === label && !!n.props.onClick)[0];

describe('where the bar shows', () => {
  it('steps aside for the drive HUD, its rest stop, first run and recovery only', () => {
    for (const path of ['/', '/drive', '/drive/rest', '/permissions', '/recovery']) expect(barHiddenOn(path)).toBe(true);
    for (const path of ['/explore', '/profile', '/board/new', '/drive/result/abc', '/journal/abc', '/winding/x/ready']) {
      expect(barHiddenOn(path)).toBe(false);
    }
  });

  it('lights the tab a screen belongs to', () => {
    expect(barTabFor('/explore')).toBe('map');
    expect(barTabFor('/board/123')).toBe('map');
    expect(barTabFor('/circuit/inje')).toBe('map');
    expect(barTabFor('/circuit/records')).toBe('records');
    expect(barTabFor('/journal/s1')).toBe('records');
    expect(barTabFor('/drive/result/s1')).toBe('records');
    expect(barTabFor('/profile')).toBe('profile');
    expect(barTabFor('/sources')).toBe('settings');
    expect(barTabFor('/boards')).toBeNull();
  });

  it('hides while a full-screen run is mounted', async () => {
    const seen: boolean[] = [];
    function Probe() {
      const hidden = useBarHiddenByScreen();
      useEffect(() => { seen.push(hidden); }, [hidden]);
      return null;
    }
    function Run() {
      useHideBottomBar();
      return null;
    }
    await act(async () => root.render(<><Probe /><Run /></>));
    expect(seen.at(-1)).toBe(true);
    await act(async () => root.render(<Probe />));
    expect(seen.at(-1)).toBe(false);
  });
});

describe('BottomBar', () => {
  it('shows 미니맵, 프로필, 기록 and 설정 and marks the current one', async () => {
    await act(async () => root.render(<BottomBar pathname="/journal/s1" bottomInset={24} />));
    for (const label of ['미니맵', '프로필', '기록', '설정']) expect(tab(label)).toBeTruthy();
    expect(tab('기록').props.accessibilityState).toEqual({ selected: true });
    expect(tab('미니맵').props.accessibilityState).toEqual({ selected: false });
  });

  // The real tab switch was checked on the Android emulator (DECISIONS 26.12.15): a mocked router only pins the order.
  it('closes stacked screens, then switches tab or opens a fresh driver card, and ignores the screen already shown', async () => {
    const calls: string[] = [];
    jest.mocked(router.canDismiss).mockReturnValue(true);
    jest.mocked(router.dismissAll).mockImplementation(() => { calls.push('dismissAll'); });
    jest.mocked(router.navigate).mockImplementation(href => { calls.push(`navigate ${String(href)}`); });
    jest.mocked(router.push).mockImplementation(href => { calls.push(`push ${String(href)}`); });
    await act(async () => root.render(<BottomBar pathname="/board/new" bottomInset={0} />));
    await act(async () => tab('기록').props.onClick());
    await act(async () => tab('프로필').props.onClick());
    expect(calls).toEqual(['dismissAll', 'navigate /records', 'dismissAll', 'push /profile']);

    calls.length = 0;
    jest.mocked(router.canDismiss).mockReturnValue(false);
    await act(async () => root.render(<BottomBar pathname="/explore" bottomInset={0} />));
    await act(async () => tab('미니맵').props.onClick());
    await act(async () => tab('설정').props.onClick());
    expect(calls).toEqual(['navigate /settings']);
  });
});
