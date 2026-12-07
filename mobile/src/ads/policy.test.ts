import { isAdAllowedOnPath } from './policy';

it.each([
  '/', '/drive', '/drive/rest', '/drive/result/session', '/winding/JP01/ready',
  '/guide', '/guide/JP01', '/venue', '/venue/JP01', '/recovery', '/recovery/other',
  '/permissions', '/nearby', '/nearby/other', '/winding', '/winding/JP01/briefing',
  '/explore', '/settings', '/search', '/saved', '/records/other', '/sources/other',
  '/journal', '/journal/session/other', '/journal/..', '/unknown',
])('blocks banners on %s', (pathname) => {
  expect(isAdAllowedOnPath(pathname)).toBe(false);
});

it.each(['/records', '/journal/session-1', '/sources'])('allows banners on %s', (pathname) => {
  expect(isAdAllowedOnPath(pathname)).toBe(true);
});
