import { gates } from '../../../_source/RallyRoadbook_v2.1/data/timing-gates.json';

export const inje = gates[0];
type Sample = { monoMs: number; lonLat: number[]; accuracyM: number | null };
type Context = { sessionAuthorized: boolean; armed: boolean; sameClockEpoch: boolean; pitCloser?: boolean };
type Boundary = { code: string; at?: number };

const [lon, lat] = inje.centerLonLat;
const rad = Math.PI / 180;
const e2 = 1 - (1 - 1 / 298.257223563) ** 2;
const w = 1 - e2 * Math.sin(lat * rad) ** 2;
const east = rad * 6378137 * Math.cos(lat * rad) / Math.sqrt(w);
const north = rad * 6378137 * (1 - e2) / w ** 1.5;

function local(value: Sample) {
  const x = (value.lonLat[0] - lon) * east;
  const y = (value.lonLat[1] - lat) * north;
  const along = x * inje.forwardENU[0] + y * inje.forwardENU[1];
  return { s: Math.abs(along) < 0.0001 ? 0 : along, u: x * inje.rightENU[0] + y * inje.rightENU[1], at: value.monoMs };
}

/** The raw finite gate is independent of the display map and any snapped progress. */
export class GateDetector {
  private last?: ReturnType<typeof local>;
  private negative = false;
  private crossing?: number;

  constructor(private readonly layoutId: string) {}

  reset(code = 'UNCONFIRMED'): Boundary {
    this.last = undefined;
    this.negative = false;
    this.crossing = undefined;
    return { code };
  }

  accept(sample: Sample, context: Context): Boundary {
    if (!context.sessionAuthorized) return this.reset('DRIVE_LOG_ONLY');
    if (!inje.layoutIds.includes(this.layoutId)) return this.reset('NO_GATE');
    if (!context.armed) return this.reset('NOT_ARMED');
    if (!context.sameClockEpoch) return this.reset('CLOCK_BREAK');
    if (context.pitCloser) return this.reset('PIT');
    const accuracy = sample.accuracyM;
    if (accuracy === null || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 8) return this.reset('POOR_FIX');
    const b = local(sample);
    const a = this.last;
    if (!Number.isFinite(b.s + b.u + b.at)) return this.reset('POOR_FIX');
    this.last = b;
    if (!a) return { code: 'UNCONFIRMED' };
    const dt = b.at - a.at;
    if (dt <= 0) return this.reset('TIME_ORDER');
    if (dt > 2500) {
      const result = this.reset('GAP');
      this.last = b;
      return result;
    }
    if (a.s <= -5.9999) this.negative = true;
    if (a.s >= 6 && b.s <= -6) return this.reset('WRONG_DIRECTION');
    if (this.negative && a.s < 0 && b.s >= 0) {
      const ds = b.s - a.s;
      const fraction = -a.s / ds;
      if (Math.abs(a.u + (b.u - a.u) * fraction) > inje.halfWidthM) return this.reset('OUTSIDE_SEGMENT');
      if (Math.abs(b.u - a.u) > ds) return this.reset('WRONG_DIRECTION');
      if (ds * 1000 / dt < 2) return this.reset();
      this.crossing = a.at + fraction * dt;
    }
    if (b.s < 0) {
      if (a.s >= 0) this.negative = false;
      this.crossing = undefined;
    }
    if (this.crossing !== undefined && b.s >= 5.9999) {
      const at = Math.round(this.crossing);
      this.reset();
      return { code: 'CROSS', at };
    }
    return { code: 'UNCONFIRMED' };
  }
}

export type LapReason = 'VALID' | 'REFERENCE' | 'SIMULATED' | 'IN_LAP' | 'INVALID_LAYOUT' | 'PARTIAL' | 'INTERRUPTED' | 'GAP';
export type Lap = { lapIndex: number; start: number; end: number; reason: LapReason };
type Event = { t: number; op: string; progress?: number; forwardRatio?: number; durationMs?: number };

export class LapRecorder {
  readonly laps: Lap[] = [];
  start: number | null = null;
  private progress = 0;
  private interrupted = false;
  private wrongLayout = false;
  private identity = false;
  private checks: number[] = [];

  constructor(private source: string, private gateStatus: string) {}

  private verdict(): LapReason {
    if (this.wrongLayout) return 'INVALID_LAYOUT';
    if (this.interrupted) return 'INTERRUPTED';
    if (this.checks.join() !== '0.25,0.5,0.75' || !this.identity || this.progress < 0.9) return 'INVALID_LAYOUT';
    if (this.source !== 'device') return 'SIMULATED';
    return this.gateStatus === 'field_verified' ? 'VALID' : 'REFERENCE';
  }

  apply({ t, op, progress, forwardRatio, durationMs }: Event) {
    if (this.start !== null && t < this.start) return;
    if (op === 'validForwardCross') {
      if (this.start !== null) {
        if (t - this.start < 30_000) return;
        this.close(t, this.verdict());
      }
      this.start = t;
      this.checks = [];
      this.identity = false;
      this.interrupted = false;
      this.wrongLayout = false;
      this.progress = 0;
    } else if (this.start !== null) {
      if (op === 'check' && progress !== undefined) this.checks.push(progress);
      if (op === 'wrongLayout') this.wrongLayout = true;
      if (op === 'identity') this.identity = true;
      if (op === 'progress' && forwardRatio !== undefined) this.progress = forwardRatio;
      if (op === 'continuityGap' && durationMs !== undefined && durationMs > 5000) this.interrupted = true;
      if (op === 'interrupt') this.close(t, 'INTERRUPTED');
      if (op === 'offTrack') this.close(t, this.wrongLayout ? 'INVALID_LAYOUT' : 'INTERRUPTED');
      if (op === 'signalGap') this.close(t, 'GAP');
      if (op === 'pitEnter' || op === 'stop') this.close(t, op === 'pitEnter' ? 'IN_LAP' : 'PARTIAL');
    }
  }

  private close(end: number, reason: LapReason) {
    if (this.start !== null && end > this.start) {
      this.laps.push({ start: this.start, end, reason, lapIndex: this.laps.length + 1 });
    }
    this.start = null;
  }

  result() {
    return {
      activeLapIndex: this.start === null ? null : this.laps.length + 1,
      laps: this.laps.map(({ start, end, lapIndex, reason }) => ({
        lapIndex, durationMs: end - start, reason, pbEligible: reason === 'VALID',
        quality: reason === 'VALID' ? 'valid' : reason === 'REFERENCE' || reason === 'SIMULATED' ? 'estimated' : 'invalid',
      })),
    };
  }
}
