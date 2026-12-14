// The app-wide bottom bar (DECISIONS 26.12.15 04:12): 미니맵, 프로필, 기록, 설정 on every screen except
// where a driver is on the move or a first-run step needs the whole screen.
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import type { EdgeInsets } from 'react-native-safe-area-context';

export type BarTab = 'map' | 'profile' | 'records' | 'settings';
export const barTabs = [
  { id: 'map', label: '미니맵', href: '/explore' },
  { id: 'profile', label: '프로필', href: '/profile' },
  { id: 'records', label: '기록', href: '/records' },
  { id: 'settings', label: '설정', href: '/settings' },
] as const satisfies readonly { id: BarTab; label: string; href: string }[];

/** Height of the bar above the device's bottom inset: a 48 dp target plus its rule and padding. */
export const barHeight = 58;

// The drive HUD and its rest stop, the first-run start and permission steps, and drive recovery.
const hiddenRoutes = [/^\/$/, /^\/drive$/, /^\/drive\/rest$/, /^\/permissions$/, /^\/recovery$/];
export const barHiddenOn = (pathname: string) => hiddenRoutes.some(route => route.test(pathname));

// Sub-screens light the tab they belong to, so the driver can see where 'back to the top' leads.
// Checked in order: circuit records belong to 기록 before other circuit screens fall to 미니맵.
const sections: [RegExp, BarTab][] = [
  [/^\/(profile|portrait)(\/|$)/, 'profile'],
  [/^\/(records|journal|drive\/result|circuit\/records)(\/|$)/, 'records'],
  [/^\/(settings|sources|codriver)(\/|$)/, 'settings'],
  [/^\/(explore|saved|search|board|nearby|archive|winding|venue|guide|modes|circuit)(\/|$)/, 'map'],
];
export const barTabFor = (pathname: string) => sections.find(([route]) => route.test(pathname))?.[1] ?? null;

// Screens that take over the display without changing route (the circuit run and its rehearsal) hide the
// bar while they are mounted.
let hiders = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const hiddenByScreen = () => hiders > 0;

export function useHideBottomBar(active = true) {
  useEffect(() => {
    if (!active) return;
    hiders++;
    emit();
    return () => {
      hiders--;
      emit();
    };
  }, [active]);
}

export const useBarHiddenByScreen = () => useSyncExternalStore(subscribe, hiddenByScreen, hiddenByScreen);

/**
 * While the bar is shown, screens get a zero bottom inset so their footers sit on the bar. A modal covers
 * the bar, so it reads the device's own insets here; `bar` is the height the bar takes, inset included.
 */
export const ScreenFrameContext = createContext<{ device: EdgeInsets; bar: number } | null>(null);
export function useScreenFrame(insets: EdgeInsets) {
  return useContext(ScreenFrameContext) ?? { device: insets, bar: 0 };
}
