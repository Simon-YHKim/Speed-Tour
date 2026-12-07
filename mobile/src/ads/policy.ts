export type AdPlacement = 'records' | 'journal' | 'sources';

// Banner only. Interstitial, app-open, and rewarded ads can cover a driving app's screen.
export function adPlacementForPath(pathname: string): AdPlacement | undefined {
  if (pathname === '/records') return 'records';
  if (/^\/journal\/[\w-]+$/.test(pathname)) return 'journal';
  if (pathname === '/sources') return 'sources';
}

export function isAdAllowedOnPath(pathname: string) {
  return adPlacementForPath(pathname) !== undefined;
}
