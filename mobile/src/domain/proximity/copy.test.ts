import { alertPlaces } from '@/data/alerts';
import { courseLine, nearbyTitle } from './copy';

const places = alertPlaces.filter(place => place.alert);

it('gives each alertable venue its own short line, even when its name ends with punctuation', () => {
  const lines = places.map(place => {
    const title = nearbyTitle(place.name);
    const body = courseLine(place.id) ?? '';
    expect(title).toBe(`근처 코스 · ${place.name}`);
    expect(body.length).toBeGreaterThan(5);
    expect(body.length).toBeLessThanOrEqual(38);
    expect(body).not.toMatch(/도착|방문|지난번|현재|지금|확인하세요|근처에|[\r\n]/);
    return body;
  });
  expect(places).toHaveLength(55);
  expect(new Set(lines).size).toBe(places.length);
});

it('keeps the pass and the racetrack distinct', () => {
  expect(courseLine('SS1')).toContain('울산바위');
  expect(courseLine('KR-INJE')).toContain('19개');
  expect(nearbyTitle('코리아 인터내셔널 서킷 (영암)')).not.toContain('이(가)');
});

it('omits a missing description instead of implying the user is nearby', () => {
  expect(nearbyTitle(undefined)).toBe('근처 코스');
  expect(courseLine('gone')).toBeUndefined();
  expect(courseLine('constructor')).toBeUndefined();
});
