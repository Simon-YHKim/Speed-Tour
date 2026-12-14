import { haversineKm, type Coordinate } from '@/geo/nearby';
import { DriveRoute, ForwardCoverage } from './route';

export type Activity = 'moving' | 'stopped' | 'unknown';
export type Totals = { elapsedMs: number; movingMs: number; stoppedMs: number; unknownMs: number; lapCount: 0 };
export const emptyTotals = (): Totals => ({ elapsedMs: 0, movingMs: 0, stoppedMs: 0, unknownMs: 0, lapCount: 0 });
export const maxGapMs = 5000;
export function stationarySpeed(speed: number | null) {
  return speed !== null && speed >= 0 && speed <= 0.8;
}
/** GPS jitter may project a parked car slightly behind its previous position near the exit. */
export const exitJitterM = 15;

export function addInterval(totals: Totals, state: Activity, from: number, to: number): Totals {
  const ms = Math.round(to) - Math.round(from);
  if (!Number.isSafeInteger(ms) || ms < 0) throw new Error('Invalid drive interval');
  const key = `${state}Ms` as const;
  return { ...totals, elapsedMs: totals.elapsedMs + ms, [key]: totals[key] + ms };
}

export type Fix = Coordinate & {
  utcMs: number; tick: number; accuracy: number | null; speed: number | null; heading?: number; source: 'device' | 'demo';
};
export type Observation = Omit<Fix, 'tick'>;
type LocationSample = {
  timestamp: number; mocked?: boolean;
  coords: { latitude: number; longitude: number; accuracy: number | null; speed: number | null; heading?: number | null };
};
export function normalizeLocation(sample: LocationSample): Observation {
  const { latitude: lat, longitude: lon, accuracy, speed, heading } = sample.coords;
  return { lat, lon, accuracy, speed, utcMs: Math.round(sample.timestamp), source: sample.mocked ? 'demo' : 'device',
    ...(heading != null && heading >= 0 && heading < 360 ? { heading } : {}) };
}
export type DriveSummary = { totals: Totals; distanceM: number; complete: boolean };
export type Signal = 'waiting' | 'device' | 'offRoute' | 'demo';

export function goodPosition(fix: Observation) {
  return fix.source === 'device' && fix.accuracy !== null && fix.accuracy >= 0 && fix.accuracy <= 15 &&
    Math.abs(fix.lat) <= 90 && Math.abs(fix.lon) <= 180;
}

export function speedKmh(speed: number | null) {
  return speed !== null && Number.isFinite(speed) && speed >= 0 ? Math.round(speed * 3.6) : null;
}

/** The committed cursor follows observations. Display/checkpoint tails are previews so delayed
 * observations can still resolve them. Commands alone seal an unobserved tail. */
export class DriveRecorder {
  private previous: Fix | null = null;
  private activity: Activity = 'unknown';
  private candidate: { state: Activity; since: number } | null = null;
  private progress: number | null = null;
  private progressFix: Fix | null = null;
  private matched: number | null = null;
  private readonly coverage = new ForwardCoverage();
  private nearExit = 0;
  // Arrival stays offered until the driver decides (pause, finish or continue).
  private arrived = false;
  private signal: Signal = 'waiting';
  private lastFixUtcMs: number | null = null;
  private returned = false;
  private traceSegment = 0;
  paused = false;

  constructor(private cursor: number, private summary: DriveSummary, readonly route: DriveRoute) {}

  disconnect(tick: number) {
    this.summary = this.at(tick);
    this.cursor = Math.max(this.cursor, tick);
    this.previous = null;
    this.candidate = null;
    this.activity = 'unknown';
    this.matched = null;
    this.progressFix = null;
    this.nearExit = 0;
    this.signal = 'waiting';
  }

  setPaused(paused: boolean, tick: number) {
    this.disconnect(tick);
    this.arrived = false;
    this.paused = paused;
  }

  /** Time the process could not observe (a clock discontinuity) leaves the total incomplete. */
  markIncomplete() {
    this.summary = { ...this.summary, complete: false };
  }

  private at(tick: number): DriveSummary {
    return { ...this.summary, totals: addInterval(this.summary.totals, this.paused ? 'stopped' : 'unknown',
      this.cursor, Math.max(this.cursor, tick)) };
  }

  /** Returns whether the fix entered the observation chain (only those may be stored as trace). */
  observe(fix: Fix): boolean {
    if (this.paused || !Number.isSafeInteger(fix.tick) || !Number.isSafeInteger(fix.utcMs)) return false;
    if (fix.tick < this.cursor) {
      this.disconnect(this.cursor);
      return false;
    }
    if (fix.tick === this.previous?.tick) return false;
    const previous = this.previous;
    const good = goodPosition(fix);
    // Both the placed ticks and the observation stamps must be within the gap, so a late callback
    // can never shrink a real signal gap into an adjacent pair.
    const adjacent = previous !== null && good && goodPosition(previous) && fix.tick - previous.tick <= maxGapMs &&
      fix.utcMs > previous.utcMs && fix.utcMs - previous.utcMs <= maxGapMs;
    const speed = speedKmh(fix.speed) !== null ? fix.speed : null;
    const timed = adjacent && speed !== null && speedKmh(previous.speed) !== null;
    if (!timed) {
      this.candidate = null;
      this.activity = 'unknown';
    }
    let totals = addInterval(this.summary.totals, this.activity, this.cursor, fix.tick);
    const next = good && speed !== null ? (speed >= 1.5 ? 'moving' : stationarySpeed(speed) ? 'stopped' : null) : null;
    if (next && next !== this.activity) {
      if (this.candidate?.state !== next) this.candidate = { state: next, since: fix.tick };
      const span = fix.tick - this.candidate.since;
      if (span >= (next === 'moving' ? 3000 : 5000)) {
        const oldKey = `${this.activity}Ms` as const;
        const newKey = `${next}Ms` as const;
        totals = { ...totals, [oldKey]: totals[oldKey] - span, [newKey]: totals[newKey] + span };
        this.activity = next;
        this.candidate = null;
      }
    } else this.candidate = null;

    const stepM = adjacent ? haversineKm(previous, fix) * 1000 : 0;
    this.summary = { ...this.summary, totals, distanceM: this.summary.distanceM + stepM };
    const projection = good ? this.route.match(fix) : null;
    // A nearby opposite leg can be hundreds of metres ahead along the route.
    // Compare against the last accepted fix, not the previous (possibly rejected) projection.
    const anchor = this.progressFix;
    const jump = adjacent && projection !== null && this.progress !== null && anchor !== null &&
      fix.tick - anchor.tick <= maxGapMs && fix.utcMs - anchor.utcMs <= maxGapMs &&
      Math.abs(projection - this.progress) * this.route.lengthM > haversineKm(anchor, fix) * 1000 + 30;
    const along = jump ? null : projection;
    if (!adjacent) this.nearExit = 0;
    const advance = adjacent && this.matched !== null && along !== null ? along - this.matched : 0;
    // Ignore projection jumps at switchbacks and never credit the distance across a gap.
    if (advance > 0 && along !== null && this.matched !== null && advance * this.route.lengthM <= stepM + 30) {
      this.coverage.add(this.matched, along);
    }
    const atExit = along !== null && along >= 0.9 && this.coverage.fraction >= 0.9 - 1e-9 &&
      advance * this.route.lengthM >= -exitJitterM && this.route.exit && haversineKm(fix, this.route.exit) <= 0.030;
    this.nearExit = atExit ? this.nearExit + 1 : 0;
    if (this.nearExit >= 2) this.arrived = true;
    if (along !== null) { this.progress = along; this.progressFix = fix; }
    else if (!jump) this.progressFix = null;
    this.matched = along;
    this.signal = fix.source === 'demo' ? 'demo' : !good || speed === null || jump ? 'waiting' :
      along === null && this.route.lengthM > 0 ? 'offRoute' : 'device';
    this.returned = good && this.lastFixUtcMs !== null && !adjacent;
    if (this.returned) this.traceSegment++;
    if (good) this.lastFixUtcMs = fix.utcMs;
    this.previous = fix;
    this.cursor = fix.tick;
    return true;
  }

  snapshot(tick: number) {
    const fresh = this.previous !== null && tick - this.previous.tick <= maxGapMs;
    const position = fresh && this.previous && goodPosition(this.previous) ? this.previous : null;
    return { ...this.at(tick), paused: this.paused, progress: this.progress,
      covered: this.coverage.segments, returned: !!position && this.returned, traceSegment: this.traceSegment,
      stationary: !!position && stationarySpeed(position.speed),
      matched: !!fresh && this.matched !== null, suggestEnd: !this.paused && this.arrived,
      position: position ? { lat: position.lat, lon: position.lon } : null,
      speed: position ? speedKmh(position.speed) : null, signal: fresh ? this.signal : 'waiting' as Signal,
      activity: this.paused ? 'stopped' as const : fresh ? this.activity : 'unknown' as const,
      lastFixUtcMs: this.lastFixUtcMs };
  }
}
