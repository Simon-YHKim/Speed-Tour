import { type Fix } from '@/domain/drive';
import { DriveRoute } from '@/domain/drive/route';
import { findCourse } from '@/winding/catalog';
import { Rehearsal, estimateLead, bends } from './rehearsal';

const point = (east: number, north = 0) => ({ lat: north / 111195, lon: east / 111195 });
const road = new DriveRoute([point(0), point(120), point(120, -160)], null);
function fix(sec: number, east: number, speed = 10, extra: Partial<Fix> = {}): Fix {
  return { ...point(east), speed, accuracy: 5, tick: sec * 1000, utcMs: sec * 1000, source: 'device', ...extra };
}

it('only proposes a bend once, after a reliable crossing, without a sensor', () => {
  const trial = new Rehearsal(road);
  expect(bends(road)[0]).toMatchObject({ side: '오른쪽' });
  for (let i = 0; i < 10; i++) trial.observe(fix(i, i * 10), i * 1000, null);
  expect(trial.report().events).toHaveLength(1);
  expect(trial.report().events[0]).toMatchObject({ side: '오른쪽', usedMotion: false, status: '예고' });
  trial.reset();
  for (let i = 0; i < 10; i++) trial.observe(fix(i, i * 10), i * 1000, null);
  expect(trial.report().events).toHaveLength(1);
});

it('defers an estimate when braking and budgets time for speech and output latency', () => {
  expect(estimateLead(15, 0, 6)).toBe(90);
  expect(estimateLead(15, -1, 6)).toBeLessThan(90);
  expect(estimateLead(40, 0, 9)).toBe(180);
  expect(estimateLead(2, 0, 4)).toBe(40);
  const trial = new Rehearsal(road, 4);
  trial.observe(fix(0, 28, 20), 0, null);
  trial.observe(fix(1, 50, 20), 1000, null);
  expect(trial.report().events[0]?.status).toBe('시간 부족');
});

it.each([
  { source: 'demo' as const }, { speed: 0 }, { speed: null }, { accuracy: 16 }, { heading: 270 },
])('skips an interrupted crossing and never queues it on recovery %j', bad => {
  const trial = new Rehearsal(road);
  trial.observe(fix(0, 40), 0, null);
  trial.observe(fix(1, 50, 10, bad), 1000, null);
  trial.observe(fix(2, 60), 2000, null);
  trial.observe(fix(3, 70), 3000, null);
  expect(trial.report().events).toEqual([]);
});

it('rejects an inconsistent yaw, delayed fix, wrong direction and discontinuous progress', () => {
  const trial = new Rehearsal(road);
  trial.observe(fix(0, 30), 0, null);
  trial.observe(fix(1, 40), 1000, { yaw: 90, acceleration: 0 });
  trial.observe(fix(2, 50), 5200, null);
  trial.observe(fix(6, 60), 6000, null);
  trial.observe(fix(7, 40), 7000, null);
  trial.observe(fix(8, 110), 8000, null);
  expect(trial.report().events).toEqual([]);
  expect(trial.report().held).toBeGreaterThan(1);
});

it('compares the local trajectory to the gyro and resists a wrong leg on SS2', () => {
  const route = new DriveRoute(findCourse('SS2')!.route, null);
  const trial = new Rehearsal(route);
  const a = route.points[97];
  trial.observe(fix(0, 0, 10, { ...a, heading: 238 }), 0, null);
  const b = { lat: a.lat - 11.69 / 111195, lon: a.lon + 9.08 / (111195 * Math.cos(a.lat * Math.PI / 180)) };
  trial.observe(fix(1, 0, 10, { ...b, accuracy: 15, heading: 238 }), 1000, { yaw: 0, acceleration: 0 });
  expect(trial.report().events).toEqual([]);
  expect(trial.report().held).toBeGreaterThan(0);
});

it('uses consistent motion data without treating a phone movement as braking', () => {
  const trial = new Rehearsal(road);
  for (let i = 0; i < 9; i++) trial.observe(fix(i, i * 10), i * 1000, { yaw: 0, acceleration: -3 });
  expect(trial.report().events[0]).toMatchObject({ usedMotion: true, status: '예고', braking: false });
  expect(trial.report().sensorPairs).toBeGreaterThan(0);
});

it('moves the crossing later only when measured speed and motion agree on deceleration', () => {
  const trial = new Rehearsal(road);
  trial.observe(fix(0, 20, 14), 0, null);
  trial.observe(fix(1, 34, 13), 1000, { yaw: 0, acceleration: -1 });
  trial.observe(fix(2, 46, 12), 2000, { yaw: 0, acceleration: -1 });
  trial.observe(fix(3, 58, 11), 3000, { yaw: 0, acceleration: -1 });
  expect(trial.report().events).toHaveLength(0);
  // A 10 m/s measured speed and -1 m/s² yield a 50 m lead. At 51 m, wait.
  trial.observe(fix(4, 69, 10), 4000, { yaw: 0, acceleration: -1 });
  expect(trial.report().events).toHaveLength(0);
  trial.observe(fix(5, 79, 9), 5000, { yaw: 0, acceleration: -1 });
  expect(trial.report().events[0]).toMatchObject({ braking: true, status: '예고', elapsedMs: 5000 });
});

it('does not choose between adjacent return legs without unique evidence', () => {
  const parallel = new DriveRoute([point(0), point(200), point(200, 20), point(0, 20)], null);
  const trial = new Rehearsal(parallel);
  trial.observe(fix(0, 20, 10, point(20, 10)), 0, null);
  trial.observe(fix(1, 30, 10, point(30, 10)), 1000, null);
  expect(trial.report()).toMatchObject({ held: 2, pairs: 0 });
  trial.observe(fix(2, 40, 10, { ...point(40, 10), heading: 90 }), 2000, null);
  trial.observe(fix(3, 50, 10, { ...point(50, 10), heading: 90 }), 3000, null);
  expect(trial.report()).toMatchObject({ held: 2, pairs: 1 });
});

it('never re-arms an inside-threshold bend on slowdown after a tunnel', () => {
  const trial = new Rehearsal(road);
  trial.observe(fix(0, 10), 0, null);
  trial.observe(fix(6, 62), 6000, null);
  trial.observe(fix(7, 70, 6), 7000, null);
  trial.observe(fix(8, 76, 6), 8000, null);
  trial.observe(fix(9, 82, 6), 9000, null);
  expect(trial.report().events).toEqual([]);
});
