// A course drawn for the board: points the driver placed on the offline map, added at a stop, or taken from
// one of their own journals. The relay checks the same limits again (server/board), so these only keep the
// form honest before sending.
import data from '@/data/generated/cities.json';
import { haversineKm, type Coordinate } from '@/geo/nearby';

export type City = { key: string; sido: string; name: string; lat: number; lon: number };
export const cities = data.cities as City[];
export const cityByKey = new Map(cities.map(city => [city.key, city]));

export const courseLimits = {
  minPoints: 2, maxPoints: 60, minM: 100, maxM: 300_000, title: [2, 40], note: 500,
} as const;
// The relay accepts points inside this box (lat 33–39, lon 124–132): mainland Korea, Jeju, Ulleung and Dokdo.
const bounds = { south: 33, north: 39, west: 124, east: 132 };

const round5 = (value: number) => Math.round(value * 1e5) / 1e5;
export const roundPoint = ({ lat, lon }: Coordinate): Coordinate => ({ lat: round5(lat), lon: round5(lon) });
export const inKorea = ({ lat, lon }: Coordinate) =>
  lat >= bounds.south && lat <= bounds.north && lon >= bounds.west && lon <= bounds.east;

export function routeMeters(points: readonly Coordinate[]) {
  let km = 0;
  for (let i = 1; i < points.length; i++) km += haversineKm(points[i - 1], points[i]);
  return Math.round(km * 1000);
}

/** Adds a point unless it repeats the last one or the course is full. */
export function addPoint(points: readonly Coordinate[], point: Coordinate): Coordinate[] {
  const next = roundPoint(point);
  const last = points.at(-1);
  if (points.length >= courseLimits.maxPoints || !inKorea(next) || (last && last.lat === next.lat && last.lon === next.lon)) {
    return [...points];
  }
  return [...points, next];
}

/** The city or county whose label point is closest: a suggestion the driver can change. */
export function nearestCity(point: Coordinate, list: readonly City[] = cities) {
  let best: City | null = null;
  let bestKm = Infinity;
  for (const city of list) {
    const km = haversineKm(point, city);
    if (km < bestKm) { best = city; bestKm = km; }
  }
  return best;
}

/** Metres from `point` to the segment a–b on a local flat projection (fine at course scale). */
function offsetMeters(point: Coordinate, a: Coordinate, b: Coordinate) {
  const kx = 111_320 * Math.cos(point.lat * Math.PI / 180);
  const ky = 110_540;
  const [px, py, bx, by] = [(point.lon - a.lon) * kx, (point.lat - a.lat) * ky, (b.lon - a.lon) * kx, (b.lat - a.lat) * ky];
  const length = bx * bx + by * by;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / length));
  return Math.hypot(px - t * bx, py - t * by);
}

function douglasPeucker(points: readonly Coordinate[], tolerance: number): Coordinate[] {
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let worst = -1;
    let worstM = tolerance;
    for (let i = start + 1; i < end; i++) {
      const m = offsetMeters(points[i], points[start], points[end]);
      if (m > worstM) { worst = i; worstM = m; }
    }
    if (worst > 0) {
      keep[worst] = true;
      stack.push([start, worst], [worst, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * Turns a recorded trace into at most `maxPoints` points that still follow the road: the tolerance grows
 * from 5 m until the shape fits. Samples outside Korea or repeated are dropped first.
 */
/**
 * The longest stretch of a journal trace with no signal gap: a new clock epoch (the app restarted or recovered)
 * or more than `maxGapMs` between samples splits it. Joining across a gap would draw a straight line the car
 * never drove. `runs` is how many stretches there were.
 */
export function longestRun<T extends Coordinate & { clock_epoch_id: string; tick_ms: number }>(trace: readonly T[], maxGapMs: number) {
  const runs: T[][] = [];
  let previous: T | undefined;
  for (const sample of trace) {
    if (!previous || sample.clock_epoch_id !== previous.clock_epoch_id || sample.tick_ms - previous.tick_ms > maxGapMs ||
      sample.tick_ms < previous.tick_ms) runs.push([]);
    runs[runs.length - 1].push(sample);
    previous = sample;
  }
  let best: T[] = [];
  for (const run of runs) if (routeMeters(run) > routeMeters(best)) best = run;
  return { run: best, runs: runs.length };
}

export function simplifyTrace(trace: readonly Coordinate[], maxPoints: number = courseLimits.maxPoints): Coordinate[] {
  const clean: Coordinate[] = [];
  for (const sample of trace) {
    if (!Number.isFinite(sample.lat) || !Number.isFinite(sample.lon)) continue;
    const point = roundPoint(sample);
    const last = clean.at(-1);
    if (inKorea(point) && !(last && last.lat === point.lat && last.lon === point.lon)) clean.push(point);
  }
  if (clean.length <= maxPoints) return clean;
  for (let tolerance = 5; tolerance < 100_000; tolerance *= 1.5) {
    const simple = douglasPeucker(clean, tolerance);
    if (simple.length <= maxPoints) return simple;
  }
  return [clean[0], clean[clean.length - 1]];
}

export type CourseDraft = { city: string | null; title: string; note: string; points: Coordinate[] };
export type DraftProblem = 'city' | 'title' | 'note' | 'points' | 'short' | 'long';

// The same cleaning and refused characters as the relay (server/shared.mjs cleanText): control characters,
// zero-width and direction marks would let a title look different from what it is.
const refused = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufffd]/;
const clean = (value: string, lines: boolean) =>
  value.normalize('NFC').replace(/\r\n?/g, '\n').trim().replace(lines ? /[^\S\n]+/g : /\s+/g, ' ');
export const cleanTitle = (value: string) => clean(value, false);
export const cleanNote = (value: string) => clean(value, true);

export function draftProblems(draft: CourseDraft): DraftProblem[] {
  const problems: DraftProblem[] = [];
  if (!draft.city || !cityByKey.has(draft.city)) problems.push('city');
  const title = cleanTitle(draft.title);
  const length = Array.from(title).length;
  if (length < courseLimits.title[0] || length > courseLimits.title[1] || refused.test(title)) problems.push('title');
  const note = cleanNote(draft.note);
  if (Array.from(note).length > courseLimits.note || refused.test(note.replace(/\n/g, ''))) problems.push('note');
  if (draft.points.length < courseLimits.minPoints) problems.push('points');
  else {
    const meters = routeMeters(draft.points);
    if (meters < courseLimits.minM) problems.push('short');
    if (meters > courseLimits.maxM) problems.push('long');
  }
  return problems;
}

/** A post's date in Korea, e.g. 2026.12.15. */
export function postDate(ms: number) {
  const d = new Date(ms + 9 * 3600_000);
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
}
