import { expect, it } from '@jest/globals';
import { trackFor } from '@/archive/catalog';
import { routes } from '@/data/generated/trackRoutes.json';
import { haversineKm } from '@/geo/nearby';
import { type Observation } from '@/domain/drive';
import { point, TrackRun } from './run';
import { coords } from './injePit.json';

const full = trackFor('KR-INJE', 'KR-INJE::full')!;
const north = trackFor('KR-INJE', 'KR-INJE::north')!;
function feed(run: TrackRun, path: number[][], start = 1000, options: Partial<Observation> = {}) {
  let t = start;
  // Densify the simplified display line for 1 Hz test observations.
  const dense = path.flatMap(([x, y], i) => {
    if (!i) return [[x, y]];
    const [a, b] = path[i - 1];
    const n = Math.ceil(haversineKm(point([x, y]), point([a, b])) * 1000 / 22);
    return Array.from({ length: n }, (_, j) => [a + (x - a) * (j + 1) / n, b + (y - b) * (j + 1) / n]);
  });
  for (const [lon, lat] of dense) {
    run.observe({ lat, lon, accuracy: 3, speed: 12, source: 'device', utcMs: t, ...options }, t, t);
    t += 1000;
  }
  return t;
}

it.each([full, north])('records only a reference on a full $id traversal', track => {
  const run = new TrackRun(track, true);
  feed(run, [track.coords.at(-2)!, ...track.coords, track.coords[1]]);
  expect(run.recorder.result().laps).toEqual([expect.objectContaining({ reason: 'REFERENCE', pbEligible: false })]);
  expect(run.recorder.start).not.toBeNull();
});
it('does not count the short course as a full lap', () => {
  const run = new TrackRun(full, true);
  feed(run, [north.coords.at(-2)!, ...north.coords, north.coords[1]]);
  expect(run.recorder.laps[0].reason).toBe('INVALID_LAYOUT');
});
it('never opens a lap on the pit lane, with mock fixes or without a permitted gate', () => {
  const run = new TrackRun(full, true);
  feed(run, coords);
  feed(run, [full.coords.at(-2)!, ...full.coords], 60000, { source: 'demo' });
  expect(run.recorder.start).toBeNull();
  for (const route of routes) {
    const session = new TrackRun(route, !route.gateId);
    feed(session, [full.coords.at(-2)!, ...full.coords]);
    expect(session.recorder.start).toBeNull();
  }
});
it('rejects stale crossings and never bridges clock discontinuities', () => {
  const run = new TrackRun(full, true);
  const t = feed(run, [full.coords.at(-2)!, ...full.coords.slice(0, 3)]);
  expect(run.recorder.start).not.toBeNull();
  const [lon, lat] = full.coords[3];
  run.observe({ lat, lon, speed: null, accuracy: 2, utcMs: t + 7000, source: 'device' }, t, t + 7000);
  expect(run.recorder.laps[0].reason).toBe('INTERRUPTED');
  expect(run.recorder.start).toBeNull();
});
it('preserves an interrupted lap on a long GPS gap, then closes an in-lap at pit entry', () => {
  const run = new TrackRun(full, true);
  const t = feed(run, [full.coords.at(-2)!, ...full.coords.slice(0, 30)]);
  const end = feed(run, [...full.coords.slice(30), full.coords[1]], t + 6000);
  feed(run, coords, end);
  expect(run.recorder.laps.map(lap => lap.reason)).toEqual(['GAP', 'IN_LAP']);
  expect(run.recorder.laps[0].end).toBe(t - 1000);
});

it('closes an open lap at the last fix on signal loss, even if reception returns immediately', () => {
  const run = new TrackRun(full, true);
  const t = feed(run, [full.coords.at(-2)!, ...full.coords.slice(0, 12)]);
  expect(run.recorder.start).not.toBeNull();
  run.signalGap();
  expect(run.fix).toBeNull();
  expect(run.recorder.laps[0]).toMatchObject({ reason: 'GAP', end: t - 1000 });
  feed(run, full.coords.slice(12, 15), t);
  expect(run.recorder.start).toBeNull();
  expect(run.awaitingNewLap).toBe(true);
  expect(run.recorder.laps).toHaveLength(1);
});

it('does not count fresh but off-track fixes as lap continuity', () => {
  const run = new TrackRun(full, true);
  const t = feed(run, [full.coords.at(-2)!, ...full.coords.slice(0, 30)]);
  for (let i = 0; i < 7; i++) feed(run, [[127, 37]], t + i * 1000);
  feed(run, [...full.coords.slice(30), full.coords[1]], t + 7000);
  expect(run.recorder.laps[0]?.reason).toBe('INTERRUPTED');
});
it('tolerates minor receiver skew without showing a future fix or accepting stale data', () => {
  const run = new TrackRun(full, true);
  const [lon, lat] = full.coords[0];
  run.observe({ lat, lon, speed: 0, accuracy: 2, utcMs: 1001, source: 'device' }, 1000, 1000);
  expect(run.fix?.tick).toBe(1000);
  run.observe({ lat, lon, speed: 0, accuracy: 2, utcMs: 4000, source: 'device' }, 2000, 2000);
  expect(run.fix?.tick).toBe(1000);
});

it('rejects an impossible jump across the line and requires a fresh approach', () => {
  const run = new TrackRun(full, true);
  [37.9996, 38.0013].forEach((lat, i) => {
    const t = 1000 + i * 250;
    run.observe({ lat, lon: 128.291362, speed: 5, accuracy: 2, utcMs: t, source: 'device' }, t, t);
  });
  expect(run.recorder.start).toBeNull();
});
