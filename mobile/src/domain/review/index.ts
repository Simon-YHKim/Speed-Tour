import { maxGapMs } from '@/domain/drive';
import { DriveRoute } from '@/domain/drive/route';
import { haversineKm, type Coordinate } from '@/geo/nearby';

/** One stored trace sample (trace_samples). Speed is not stored, so it is derived from positions. */
export type ReviewSample = Coordinate & { clock_epoch_id: string; tick_ms: number; accuracy_m: number | null };
export type SpeedPoint = { alongM: number; kmh: number };
export type ReviewSegment = {
  fromM: number; toM: number;
  /** Time and distance between good fixes on the course inside this stretch. */
  observedMs: number; observedM: number;
  avgKmh: number | null; maxKmh: number | null;
  /** The signal dropped somewhere in this stretch, so its time is not the whole story. */
  gap: boolean;
};
export type DriveReview = {
  lengthM: number;
  /** Speed along the course; each line is one unbroken stretch of good fixes. Gaps stay empty. */
  lines: SpeedPoint[][];
  segments: ReviewSegment[];
  observedMs: number; offCourseMs: number; gaps: number;
  avgKmh: number | null; maxKmh: number | null;
};

/** Same bar as the HUD's good position (domain/drive goodPosition). */
export const reviewAccuracyM = 15;
/** A speed is the distance covered over at least this long, which damps 1 Hz GPS jitter. */
export const speedWindowMs = 5000;
export const segmentM = 1000;
/** A last stretch shorter than this joins the one before it. */
const tailM = 200;
/** DriveRoute.match accepts a fix up to this far from the line. */
const matchToleranceM = 30;

const usable = (sample: ReviewSample) => sample.accuracy_m !== null && sample.accuracy_m >= 0 &&
  sample.accuracy_m <= reviewAccuracyM && Number.isFinite(sample.lat) && Number.isFinite(sample.lon);

const kmh = (meters: number, ms: number) => meters / ms * 3600;

/** Unbroken runs of good fixes: a new run starts when the clock epoch changes or two fixes are too far apart in time. */
function runs(samples: readonly ReviewSample[]) {
  const result: ReviewSample[][] = [];
  let previous: ReviewSample | undefined;
  for (const sample of samples.filter(usable)) {
    if (!previous || sample.clock_epoch_id !== previous.clock_epoch_id ||
      sample.tick_ms - previous.tick_ms <= 0 || sample.tick_ms - previous.tick_ms > maxGapMs) {
      result.push([]);
    }
    result[result.length - 1].push(sample);
    previous = sample;
  }
  return result;
}

/**
 * Per-kilometre review of one stored drive. Returns null when the course has no line to measure along.
 * Never fills a gap: time with no good fix is left out of every stretch and marked as a gap instead.
 */
export function reviewDrive(route: readonly Coordinate[], samples: readonly ReviewSample[]): DriveReview | null {
  if (route.length < 2) return null;
  const line = new DriveRoute(route, null);
  if (line.lengthM <= 0) return null;
  const along = (point: Coordinate) => {
    const fraction = line.match(point);
    return fraction === null ? null : fraction * line.lengthM;
  };
  const count = Math.max(1, Math.ceil((line.lengthM - tailM) / segmentM));
  const segments: ReviewSegment[] = Array.from({ length: count }, (_, i) => ({
    fromM: i * segmentM, toM: i === count - 1 ? line.lengthM : (i + 1) * segmentM,
    observedMs: 0, observedM: 0, avgKmh: null, maxKmh: null, gap: false,
  }));
  const segmentAt = (m: number) => segments[Math.min(count - 1, Math.max(0, Math.floor(m / segmentM)))];
  const markGap = (from: number, to: number) => {
    for (let i = Math.floor(Math.min(from, to) / segmentM); i <= Math.floor(Math.max(from, to) / segmentM); i++) {
      if (segments[i]) segments[i].gap = true;
    }
  };

  const lines: SpeedPoint[][] = [];
  let observedMs = 0, observedM = 0, offCourseMs = 0, gaps = 0;
  let lastAlong: number | null = null;
  for (const run of runs(samples)) {
    const positions = run.map(along);
    if (lastAlong !== null) {
      gaps++;
      const first = positions.find(value => value !== null);
      if (first != null) markGap(lastAlong, first);
    }
    let current: SpeedPoint[] = [];
    let windowMs = 0, windowM = 0;
    for (let i = 1; i < run.length; i++) {
      const ms = run[i].tick_ms - run[i - 1].tick_ms;
      const meters = haversineKm(run[i - 1], run[i]) * 1000;
      const from = positions[i - 1], to = positions[i];
      // On switchbacks another leg can lie within the match distance. A step whose position along the
      // course moves further than the car could have driven snapped onto that leg, so it is left out
      // like an off-course step instead of crediting time to a stretch the car never reached.
      if (from === null || to === null || Math.abs(to - from) > meters + 2 * matchToleranceM) {
        offCourseMs += ms;
        if (current.length) lines.push(current);
        current = [];
        windowMs = windowM = 0;
        continue;
      }
      const segment = segmentAt((from + to) / 2);
      segment.observedMs += ms;
      segment.observedM += meters;
      observedMs += ms;
      observedM += meters;
      windowMs += ms;
      windowM += meters;
      if (windowMs >= speedWindowMs) {
        const point = { alongM: to, kmh: kmh(windowM, windowMs) };
        current.push(point);
        const here = segmentAt(to);
        here.maxKmh = Math.max(here.maxKmh ?? 0, point.kmh);
        windowMs = windowM = 0;
      }
    }
    if (current.length) lines.push(current);
    for (let i = positions.length - 1; i >= 0; i--) {
      if (positions[i] !== null) { lastAlong = positions[i]; break; }
    }
  }
  // A stretch's average is itself a measured speed, so the top speed is never below it (a short
  // stretch may end before any 5-second window does).
  for (const segment of segments) {
    if (segment.observedMs > 0) {
      segment.avgKmh = kmh(segment.observedM, segment.observedMs);
      segment.maxKmh = Math.max(segment.maxKmh ?? 0, segment.avgKmh);
    } else segment.gap = true;
  }
  const avgKmh = observedMs > 0 ? kmh(observedM, observedMs) : null;
  const speeds = [...lines.flat().map(point => point.kmh), ...segments.flatMap(x => x.maxKmh ?? [])];
  return {
    lengthM: line.lengthM, lines, segments, observedMs, offCourseMs, gaps, avgKmh,
    maxKmh: avgKmh === null ? null : Math.max(avgKmh, ...speeds),
  };
}
