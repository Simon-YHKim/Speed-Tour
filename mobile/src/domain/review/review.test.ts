import { reviewDrive, type ReviewSample } from './index';

// A straight 3 km course due north. One degree of latitude is 111.195 km on the app's sphere.
const START = { lat: 37, lon: 127 };
const degPerM = 1 / 111_195.08;
const route = [START, { lat: START.lat + 3000 * degPerM, lon: START.lon }];
const at = (m: number, east = 0) => ({ lat: START.lat + m * degPerM, lon: START.lon + east * degPerM / Math.cos(37 * Math.PI / 180) });

/** One fix per second at `mps` from `fromM`, starting at `tick`. */
function drive(fromM: number, toM: number, mps: number, tick = 0, epoch = 'e1', accuracy: number | null = 5): ReviewSample[] {
  const samples: ReviewSample[] = [];
  for (let s = 0; fromM + s * mps <= toM; s++) {
    samples.push({ ...at(fromM + s * mps), clock_epoch_id: epoch, tick_ms: tick + s * 1000, accuracy_m: accuracy });
  }
  return samples;
}

describe('reviewDrive', () => {
  it('splits a steady drive into kilometre stretches with the real speed', () => {
    const review = reviewDrive(route, drive(0, 3000, 15))!;
    expect(review.segments).toHaveLength(3);
    for (const segment of review.segments) {
      expect(segment.avgKmh).toBeCloseTo(54, 0);
      expect(segment.maxKmh).toBeCloseTo(54, 0);
      expect(segment.gap).toBe(false);
      expect(segment.observedMs).toBeGreaterThan(60_000);
    }
    expect(review.gaps).toBe(0);
    expect(review.lines).toHaveLength(1);
    expect(review.avgKmh).toBeCloseTo(54, 0);
    expect(review.observedMs).toBe(200_000);
  });

  it('leaves a signal gap empty instead of joining both sides', () => {
    const before = drive(0, 1200, 15);
    // 20 s with no fix while the car covers 300 m, then the signal returns.
    const after = drive(1500, 3000, 15, before[before.length - 1].tick_ms + 20_000);
    const review = reviewDrive(route, [...before, ...after])!;
    expect(review.gaps).toBe(1);
    expect(review.lines).toHaveLength(2);
    expect(Math.max(...review.lines[0].map(p => p.alongM))).toBeLessThanOrEqual(1200 + 1);
    expect(Math.min(...review.lines[1].map(p => p.alongM))).toBeGreaterThanOrEqual(1500);
    expect(review.segments.map(s => s.gap)).toEqual([false, true, false]);
    // The missing 20 s belong to no stretch.
    expect(review.observedMs).toBe((before.length - 1 + after.length - 1) * 1000);
  });

  it('drops fixes worse than the HUD accuracy bar and treats a long run of them as a gap', () => {
    const good = drive(0, 3000, 15);
    const blurred = good.map((s, i) => i >= 60 && i < 80 ? { ...s, accuracy_m: 40 } : s);
    const review = reviewDrive(route, blurred)!;
    expect(review.gaps).toBe(1);
    expect(review.observedMs).toBe(200_000 - 21_000);
  });

  it('starts a new stretch when the clock epoch changes', () => {
    const first = drive(0, 1500, 15, 0, 'e1');
    const second = drive(1500, 3000, 15, 0, 'e2');
    const review = reviewDrive(route, [...first, ...second])!;
    expect(review.gaps).toBe(1);
    expect(review.lines).toHaveLength(2);
  });

  it('keeps fixes off the course line out of the stretches', () => {
    const onCourse = drive(0, 1000, 15);
    const detour = drive(1000, 1500, 15, onCourse[onCourse.length - 1].tick_ms + 1000)
      .map(s => ({ ...s, ...at((s.lat - START.lat) / degPerM, 200) }));
    const review = reviewDrive(route, [...onCourse, ...detour])!;
    expect(review.offCourseMs).toBeGreaterThan(30_000);
    expect(review.segments[1].observedMs).toBe(0);
    expect(review.segments[1].gap).toBe(true);
  });

  it('reports no speed for a drive with no usable fix', () => {
    const review = reviewDrive(route, drive(0, 3000, 15, 0, 'e1', null))!;
    expect(review.avgKmh).toBeNull();
    expect(review.maxKmh).toBeNull();
    expect(review.segments.every(s => s.gap && s.avgKmh === null)).toBe(true);
  });

  it('ignores a fix that snaps onto the other leg of a hairpin', () => {
    // 1.5 km north, a 20 m hairpin, then back south beside the first leg (Gemini Carbon review).
    const hairpin = [START, at(1500), at(1500, 20), at(0, 20)];
    const fixes = drive(0, 795, 15).map(s => Math.round((s.lat - START.lat) / degPerM) === 405
      ? { ...s, ...at(405, 12) } : s);
    const review = reviewDrive(hairpin, fixes)!;
    expect(review.segments[1].observedMs).toBe(0);
    expect(review.segments[2].observedMs).toBe(0);
    expect(Math.max(...review.lines.flat().map(point => point.alongM))).toBeLessThan(800);
    expect(review.segments[0].avgKmh).toBeCloseTo(54, 0);
  });

  it('never reports a top speed below the average of the same stretch', () => {
    const first = drive(0, 1000, 15, 0, 'e1');
    // Three seconds on the next kilometre, too short for a 5-second speed window.
    const short = drive(1000, 1060, 20, 0, 'e2');
    const review = reviewDrive(route, [...first, ...short])!;
    expect(review.segments[1].avgKmh).toBeCloseTo(72, 0);
    expect(review.segments[1].maxKmh).toBe(review.segments[1].avgKmh);
    for (const segment of review.segments) {
      if (segment.avgKmh !== null) expect(segment.maxKmh!).toBeGreaterThanOrEqual(segment.avgKmh);
    }
    expect(review.maxKmh!).toBeGreaterThanOrEqual(review.avgKmh!);
  });

  it('needs a course line', () => {
    expect(reviewDrive([START], drive(0, 100, 15))).toBeNull();
  });
});
