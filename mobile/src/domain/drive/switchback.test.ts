import { nearestOnSegment, haversineKm, type Coordinate } from '@/geo/nearby';
import { findCourse } from '@/winding/catalog';
import { DriveRecorder, emptyTotals } from './index';
import { DriveRoute } from './route';

function toward(a: Coordinate, b: Coordinate, meters: number) {
  const ratio = meters / (1000 * haversineKm(a, b));
  return { lat: a.lat + ratio * (b.lat - a.lat), lon: a.lon + ratio * (b.lon - a.lon) };
}

it('keeps the last confirmed progress across repeated opposite-leg projections at Hangyeryeong', () => {
  const p = findCourse('SS2')!.route;
  const route = new DriveRoute(p, null);
  const recorder = new DriveRecorder(0, { totals: emptyTotals(), complete: true, distanceM: 0 }, route);
  const origin = p[97];
  const wrong = toward(origin, nearestOnSegment(origin, p[106], p[107]), 14.8);
  const at = route.project(origin).alongM;
  expect(route.project(wrong).alongM - at).toBeCloseTo(235.7, 1);
  const feed = (tick: number, point: Coordinate) => {
    recorder.observe({ ...point, tick, utcMs: tick, source: 'device', speed: 10, accuracy: 15 });
    return recorder.snapshot(tick);
  };
  const baseline = feed(0, origin);
  for (const time of [1000, 2000]) {
    expect(feed(time, wrong)).toMatchObject({ progress: baseline.progress, matched: false, signal: 'waiting' });
  }
  expect(feed(3000, p[98])).toMatchObject({ matched: true, signal: 'device' });
});
