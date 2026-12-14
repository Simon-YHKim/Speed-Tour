import { routes } from '@/data/generated/trackRoutes.json';
import { goodPosition, type Fix, type Observation } from '@/domain/drive';
import { DriveRoute, ForwardCoverage } from '@/domain/drive/route';
import { haversineKm, nearestOnSegment, type Coordinate } from '@/geo/nearby';
import pit from './injePit.json';
import { GateDetector, inje, LapRecorder } from './timing';

export type Track = (typeof routes)[number];
export const point = ([lon, lat]: number[]) => ({ lat, lon });
const pitLane = new DriveRoute(pit.coords.map(point), null);
const distance = (a: Coordinate, b: Coordinate) => haversineKm(a, b) * 1000;
export function canTime(track: Track) {
  return track.gateId === inje.gateId && inje.layoutIds.includes(track.id) && inje.status === 'provisional';
}

export class TrackRun {
  readonly recorder = new LapRecorder('device', 'provisional');
  readonly timed: boolean;
  readonly route: DriveRoute;
  private others: DriveRoute[] = [];
  private gate: GateDetector;
  private offset?: number;
  private coverage = new ForwardCoverage();
  private next = 0;
  private previous?: { fix: Fix; alongM: number };
  private lastGood?: number;
  private seen = -1;
  fix: Fix | null = null;
  inPit = false;
  awaitingNewLap = false;

  constructor(readonly track: Track, optIn: boolean) {
    this.timed = optIn && canTime(track);
    this.route = new DriveRoute(track.coords.map(point), null);
    this.gate = new GateDetector(track.id);
    if (this.timed) this.others = routes.filter(route => route.id !== track.id &&
      route.venueId === track.venueId && route.gateId === track.gateId).map(route => new DriveRoute(route.coords.map(point), null));
  }

  private resetFix() {
    this.fix = null;
    this.previous = undefined;
    this.lastGood = undefined;
    this.gate.reset();
  }

  // End at the last observation, never the callback or the next received point.
  signalGap() {
    if (this.fix && this.timed) {
      this.recorder.apply({ op: 'signalGap', t: this.fix.tick });
      this.awaitingNewLap = true;
    }
    this.resetFix();
  }

  boundary(t: number, op: 'pitEnter' | 'interrupt' | 'stop') {
    this.resetFix();
    this.recorder.apply({ op, t });
    this.awaitingNewLap = this.timed;
    this.seen = Math.max(t, this.seen);
    this.inPit = op === 'pitEnter';
  }

  // Expo wall timestamps are mapped to the session clock only for reference laps.
  observe(sample: Observation, elapsed: number, wall: number) {
    const offset = wall - elapsed;
    if (this.offset !== undefined && Math.abs(this.offset - offset) >= 1000) {
      this.boundary(elapsed, 'interrupt');
      this.offset = offset;
      return;
    }
    this.offset ??= offset;
    const observed = Math.round(sample.utcMs - this.offset);
    // Millisecond rounding and OS hand-off may lead receipt slightly. Never put a fix in the future.
    if (observed > elapsed + 50) return;
    const t = Math.min(observed, elapsed);
    if (!Number.isSafeInteger(t) || t < 0 || elapsed - t > 2500 || t <= this.seen) return;
    this.seen = t;
    const fix = { ...sample, tick: t };
    if (!goodPosition(fix)) return this.signalGap();
    if (this.fix && t - this.fix.tick > 5000) this.signalGap();
    this.fix = fix;
    if (!this.timed) return;
    if (this.lastGood !== undefined && t - this.lastGood > 5000) {
      // Fresh positions outside the circuit do not establish lap continuity.
      this.recorder.apply({ op: 'offTrack', t: this.lastGood });
      this.awaitingNewLap = true;
      this.lastGood = undefined;
      this.previous = undefined;
      this.gate.reset();
    }
    const { nearestM, alongM } = this.route.project(fix);
    const pitM = pitLane.project(fix).nearestM;
    if (pitM <= 12 && pitM + Math.max(4, 2 * fix.accuracy!) < nearestM) {
      this.boundary(t, 'pitEnter');
      this.fix = fix;
      return;
    }
    const uncertain = pitM <= 30 && pitM - nearestM <= Math.max(4, 2 * fix.accuracy!);
    if (nearestM > 30 || uncertain) {
      if (nearestM > 30 && this.others.some(other => other.project(fix).nearestM <= 15)) {
        this.recorder.apply({ op: 'wrongLayout', t });
      }
      this.previous = undefined;
      this.gate.reset();
      return;
    }
    const last = this.previous;
    if (last && distance(last.fix, fix) > 0.1 * (t - last.fix.tick) + 15) {
      // Discontinuity: neither the gate nor coverage may bridge this pair.
      this.previous = undefined;
      this.gate.reset();
      return;
    }
    this.lastGood = t;
    this.inPit = false;
    const crossing = this.gate.accept({ monoMs: t, lonLat: [fix.lon, fix.lat], accuracyM: fix.accuracy },
      { armed: true, sameClockEpoch: true, sessionAuthorized: true });
    this.previous = { fix, alongM };
    if (last && this.recorder.start !== null) {
      const dt = t - last.fix.tick;
      const forward = alongM - last.alongM;
      const delta = distance(last.fix, fix);
      if (dt <= 5000 && forward > 0 && forward <= delta * 1.5 + 15) {
        const length = this.route.lengthM;
        this.coverage.add(last.alongM / length, alongM / length);
        this.recorder.apply({ op: 'progress', t, forwardRatio: this.coverage.fraction });
        const layouts = inje.gatesByLayout;
        const { completeness, layoutIdentity } = layouts[this.track.id as keyof typeof layouts];
        const reached = (check: typeof layoutIdentity) => {
          const target = point(check.lonLat);
          const foot = dt <= 2500 && delta <= 100 ? nearestOnSegment(target, last.fix, fix) : fix;
          return distance(target, foot) <= check.radiusM ? foot : null;
        };
        const check = completeness[this.next];
        if (check && reached(check)) {
          this.recorder.apply({ op: 'check', t, progress: check.progress });
          this.next++;
        }
        const branch = reached(layoutIdentity);
        if (branch && this.others.length && this.others.every(other =>
          this.route.project(branch).nearestM + 12 <= other.project(branch).nearestM)) {
          this.recorder.apply({ op: 'identity', t });
        }
      }
    }
    if (crossing.at !== undefined) {
      const before = this.recorder.start;
      this.recorder.apply({ op: 'validForwardCross', t: crossing.at });
      if (this.recorder.start !== before) {
        this.awaitingNewLap = false;
        this.coverage = new ForwardCoverage();
        this.next = 0;
      }
    }
  }
}
