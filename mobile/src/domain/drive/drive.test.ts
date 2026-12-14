import { drive as fixture } from '../../../../_source/RallyRoadbook_v2.1/tests/timing-fixtures.json';
import { addInterval, DriveRecorder, emptyTotals, normalizeLocation, type Activity, type Fix } from './index';
import { DriveRoute } from './route';

const a = { lat: 0, lon: 0 }, b = { lat: 0, lon: 0.001 };
const recorder = () => new DriveRecorder(0, { totals: emptyTotals(), complete: true, distanceM: 0 }, new DriveRoute([a, b], b));
function fix(tick: number, speed: number | null, overrides?: Partial<Fix>): Fix {
  return { ...a, speed, accuracy: 15, tick, utcMs: tick + 123, source: 'device', ...overrides };
}

it('accumulates the unmodified road fixture and reproduces it through sample classification', () => {
  const totals = fixture.intervals.reduce((t, i) => addInterval(t, i.state as Activity, i.t0, i.t1), emptyTotals());
  expect(totals).toEqual(fixture.expected);
  const engine = recorder();
  const observations = new Map<number, number>();
  for (const { state, t0, t1 } of fixture.intervals) {
    if (state === 'unknown') continue;
    for (let t = t0; t <= t1; t += 1000) observations.set(t, state === 'moving' ? 2 : 0);
  }
  for (const [tick, speed] of observations) engine.observe(fix(tick, speed));
  expect(engine.snapshot(fixture.expected.elapsedMs).totals).toEqual(fixture.expected);
});

it('backdates confirmed transitions and holds the previous class at intermediate speeds', () => {
  const r = recorder();
  const sample = (tick: number, speed: number) => { r.observe(fix(tick, speed)); return r.snapshot(tick).totals; };
  sample(0, 1.5);
  expect(sample(2999, 1.5).unknownMs).toBe(2999);
  expect(sample(3000, 1.5).movingMs).toBe(3000);
  expect(sample(4000, 1).movingMs).toBe(4000);
  sample(5000, 0.8);
  expect(sample(9999, 0.8).stoppedMs).toBe(0);
  expect(sample(10000, 0.8)).toMatchObject({ movingMs: 5000, stoppedMs: 5000 });
  expect(sample(11000, 1).stoppedMs).toBe(6000);
  sample(12000, 2);
  expect(sample(15000, 2)).toMatchObject({ movingMs: 8000, stoppedMs: 7000 });
});

it('distinguishes measured zero from missing, stale, inaccurate and mocked fixes', () => {
  const r = recorder();
  r.observe(fix(0, 0));
  expect(r.snapshot(5000).speed).toBe(0);
  expect(r.snapshot(5001)).toMatchObject({ speed: null, position: null, signal: 'waiting' });
  r.observe(fix(6000, null, b));
  expect(r.snapshot(6000)).toMatchObject({ speed: null, distanceM: 0, totals: { unknownMs: 6000 } });
  r.observe(fix(7000, -1, { accuracy: 16 }));
  expect(r.snapshot(7000).speed).toBeNull();
  r.observe(fix(8000, 20, { source: 'demo' }));
  expect(r.snapshot(8000)).toMatchObject({ speed: null, position: null, signal: 'demo' });
});

it('freezes route progress off course or without a fix and never bridges an observation gap', () => {
  const r = recorder();
  r.observe(fix(0, 2));
  r.observe(fix(1000, 2, { lon: 0.0005 }));
  const progress = r.snapshot(1000).progress;
  expect(progress).toBeCloseTo(0.5);
  r.observe(fix(2000, 2, { lat: 0.01, lon: 0.0008 }));
  const prior = r.snapshot(2000);
  expect(prior).toMatchObject({ progress, matched: false, signal: 'offRoute' });
  expect(r.snapshot(7001)).toMatchObject({ progress, matched: false, speed: null });
  r.observe(fix(8000, 2, b));
  expect(r.snapshot(8000)).toMatchObject({ distanceM: prior.distanceM, totals: { unknownMs: 8000 }, suggestEnd: false });
});

it('keeps distinct matched portions and marks only the first fix back after a GPS gap', () => {
  const r = recorder();
  r.observe(fix(0, 2));
  r.observe(fix(3000, 2, { lon: 0.00025 }));
  expect(r.snapshot(3000).returned).toBe(false);
  expect(r.snapshot(9000)).toMatchObject({ speed: null, position: null, matched: false });
  r.observe(fix(10000, 2, { lon: 0.00075 }));
  expect(r.snapshot(10000)).toMatchObject({ returned: true, totals: { movingMs: 3000, unknownMs: 7000 } });
  r.observe(fix(11000, 2, b));
  const m = r.snapshot(11000);
  expect(m.returned).toBe(false);
  expect(m.covered).toHaveLength(2);
  expect(m.covered[0][1]).toBeCloseTo(0.25);
  expect(m.covered[1][0]).toBeCloseTo(0.75);
});

it('requires forward coverage and two consecutive fixes within 30 m of the exit', () => {
  const r = recorder();
  r.observe(fix(0, 2));
  r.observe(fix(1000, 2, { lon: 0.00089 }));
  expect(r.snapshot(1000).suggestEnd).toBe(false);
  r.observe(fix(2000, 2, { lon: 0.00092 }));
  expect(r.snapshot(2000).suggestEnd).toBe(false);
  r.observe(fix(2000, 2, b)); // redelivery is not a second observation
  expect(r.snapshot(2000).suggestEnd).toBe(false);
  r.observe(fix(3000, 2, b));
  expect(r.snapshot(3000).suggestEnd).toBe(true);
  const partial = recorder();
  partial.observe(fix(0, 0, b)); partial.observe(fix(1000, 0, b));
  expect(partial.snapshot(1000).suggestEnd).toBe(false);
});

it('rejects a reverse pass and a forward observation outside the exit radius', () => {
  const reverse = recorder();
  [1, 0.95, 0.90].forEach((fraction, t) => reverse.observe(fix(t * 1000, 2, { lon: b.lon * fraction })));
  expect(reverse.snapshot(2000).suggestEnd).toBe(false);
  const exit = { lat: 0.001, lon: b.lon };
  const remote = new DriveRecorder(0, { totals: emptyTotals(), complete: true, distanceM: 0 }, new DriveRoute([a, b], exit));
  remote.observe(fix(0, 2)); remote.observe(fix(1000, 2, b)); remote.observe(fix(2000, 2, b));
  expect(remote.snapshot(2000).suggestEnd).toBe(false);
});

it('counts explicit rest once and starts a fresh observation chain on resume', () => {
  const r = recorder();
  r.observe(fix(0, 2)); r.observe(fix(3000, 2));
  r.setPaused(true, 3500);
  expect(r.snapshot(5000).totals.stoppedMs).toBe(1500);
  r.setPaused(false, 6500);
  r.observe(fix(7000, 0, b));
  expect(r.snapshot(7000)).toMatchObject({ distanceM: 0, totals: { elapsedMs: 7000, movingMs: 3000, stoppedMs: 3000, unknownMs: 1000 } });
});

it('normalizes the native observation timestamp and preserves a measured zero and the mock flag', () => {
  const coords = { latitude: 1, longitude: 2, accuracy: 4, speed: 0 };
  expect(normalizeLocation({ timestamp: 1234.4, coords })).toEqual({
    lat: 1, lon: 2, speed: 0, accuracy: 4, utcMs: 1234, source: 'device',
  });
  expect(normalizeLocation({ timestamp: 1, coords, mocked: true }).source).toBe('demo');
});

it('cannot accumulate 90 percent by repeating a short section after signal losses', () => {
  const r = recorder();
  let tick = 0;
  for (let i = 0; i < 12; i++) {
    r.observe(fix(tick, 2, { lon: 0.0009 }));
    r.observe(fix(tick + 1000, 2, b));
    r.observe(fix(tick + 2000, 0, b));
    expect(r.snapshot(tick + 2000).suggestEnd).toBe(false);
    tick += 10000;
  }
});

it('keeps the arrival offer through exit jitter and a later loss until the driver pauses', () => {
  const r = recorder();
  r.observe(fix(0, 2));
  r.observe(fix(1000, 2, { lon: 0.00089 }));
  r.observe(fix(2000, 2, { lon: 0.00095 }));
  r.observe(fix(3000, 0, { lon: 0.00094 })); // parked; the projection slips about 1 m back
  expect(r.snapshot(3000).suggestEnd).toBe(true);
  r.observe(fix(4000, 2, { lon: 0.0005 }));
  expect(r.snapshot(20000).suggestEnd).toBe(true);
  r.setPaused(true, 21000);
  expect(r.snapshot(21000).suggestEnd).toBe(false);
  r.setPaused(false, 22000);
  expect(r.snapshot(22000).suggestEnd).toBe(false);
});

it('never bridges a real observation gap that a late callback placed closer together', () => {
  const r = recorder();
  expect(r.observe(fix(0, 2))).toBe(true);
  expect(r.observe(fix(4000, 2, { lon: 0.0005, utcMs: 5623 }))).toBe(true);
  expect(r.snapshot(4000).distanceM).toBe(0);
  expect(r.observe(fix(4000, 2, { utcMs: 5700 }))).toBe(false);
  expect(r.observe(fix(3000, 2))).toBe(false);
});
