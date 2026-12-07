import catalog from '../../../_source/RallyRoadbook_v2.1/data/mobile-catalog.json';
import winding from './generated/winding.json';
import { decodeRoute } from './route';

describe('decodeRoute', () => {
  it('returns no points for an empty route', () => {
    expect(decodeRoute([])).toEqual([]);
  });

  it('accumulates microdegree deltas into [lon, lat] pairs', () => {
    expect(decodeRoute([128407737, 38219750, 10, -5])).toEqual([
      [128.407737, 38.21975],
      [128.407747, 38.219745],
    ]);
  });

  it('rejects an odd-length array', () => {
    expect(() => decodeRoute([1, 2, 3])).toThrow('even');
  });

  // Same check as the Python test, run on the app side: the bundled data decodes back to the
  // kit's coordinates bit for bit.
  it('reproduces the kit coordinates exactly for every bundled venue', () => {
    const coordsById = new Map(catalog.courses.map((c) => [c.id, c.coords]));
    expect(winding.venues).toHaveLength(54);
    for (const venue of winding.venues) {
      expect(decodeRoute(venue.routeE6Delta)).toEqual(coordsById.get(venue.layoutId));
    }
  });
});
