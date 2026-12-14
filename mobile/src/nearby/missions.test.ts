import { describe, expect, it } from '@jest/globals';

import { missionVenues, nearbyMissions, placeMarkers, type Mission } from './missions';
import { roadPath } from './roadBasemap';

const origin = { lat: 0, lon: 0 };
const fixture = missionVenues[0];
const east = (id: string, km: number): Mission => ({ ...fixture, id, point: { lat: 0, lon: 180 * km / (Math.PI * 6371.0088) } });

describe('offline missions', () => {
  it('contains every physical winding and circuit place and selects the documented Inje entrance', () => {
    expect(missionVenues.filter(venue => venue.kind === 'winding')).toHaveLength(54);
    expect(missionVenues.filter(venue => venue.kind === 'circuit')).toHaveLength(60);
    const inje = missionVenues.find(venue => venue.id === 'KR-INJE');
    expect(inje).toMatchObject({ point: { lat: 38.0054124, lon: 128.2905929 }, browseOnly: true });
    expect(nearbyMissions({ lat: 38.21975, lon: 128.407737 }).map(({ venue }) => venue.id)).toEqual(expect.arrayContaining(['SS1', 'KR-INJE']));
  });

  it('filters by geodesic distance at 50 km and keeps nearer venues first', () => {
    const results = nearbyMissions(origin, [east('far', 50.001), east('limit', 50), east('closer', 49.99)]);
    expect(results.map(result => result.venue.id)).toEqual(['closer', 'limit']);
    expect(results[0].bearing).toBeCloseTo(90);
  });

  it('groups overlapping arrows at the east edge without discarding any venue', () => {
    const results = nearbyMissions(origin, [east('a', 40), east('b', 45), east('near', 1)]);
    const markers = placeMarkers(origin, { width: 320, height: 280 }, 7, 26, results);
    expect(markers).toHaveLength(2);
    expect(markers[0].angle).toBeNull();
    expect(markers[1]).toMatchObject({ x: 294, y: 140, angle: 90 });
    expect(markers[1].results.map(result => result.venue.id)).toEqual(['a', 'b']);
  });

  it('draws bundled roads in Korea and Japan without a network source', () => {
    const frame = { width: 400, height: 320 };
    expect(roadPath({ lat: 38.21975, lon: 128.407737 }, frame, 8)).toMatch(/^M.+L/);
    expect(roadPath({ lat: 35.6762, lon: 139.6503 }, frame, 8)).toMatch(/^M.+L/);
    expect(roadPath({ lat: 0, lon: 0 }, frame, 8)).toBe('');
  });
});
