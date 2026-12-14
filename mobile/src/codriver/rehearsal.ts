import { goodPosition, type Fix } from '@/domain/drive';
import type { DriveRoute, Projection } from '@/domain/drive/route';
import { bearingDegrees, haversineKm } from '@/geo/nearby';
import type { Motion } from './motion';

type Bend = { at: number; side: '왼쪽' | '오른쪽' };
type Event = Bend & {
  elapsedMs: number; remaining: number; usedMotion: boolean; braking: boolean;
  status: '예고' | '시간 부족';
};
type Anchor = Projection & { tick: number; utcMs: number; speed: number; lead: number };
const angle = (degrees: number) => ((degrees + 540) % 360) - 180;

// Diagnostic landmarks only. No preview notes or live guidance packs enter this path.
// Group nearby, same-direction changes of bearing into one bend.
export function bends(route: DriveRoute) {
  const result: Bend[] = [];
  let at = 0, last = 0, total = 0, start = 0, heading: number | null = null;
  function flush() {
    if (Math.abs(total) >= 28) result.push({ at: start, side: total > 0 ? '오른쪽' : '왼쪽' });
    total = 0;
  }
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i];
    const next = bearingDegrees(a, b);
    if (next === null) continue;
    const change = heading === null ? 0 : angle(next - heading);
    if (Math.abs(change) >= 4) {
      if (at - last > 48 || total * change < 0) flush();
      if (!total) start = at;
      total += change;
      last = at;
    }
    at += haversineKm(a, b) * 1000;
    heading = next;
  }
  flush();
  return result;
}

// Apply corroborated acceleration for at most two seconds. No synthetic fixes.
export function estimateLead(speed: number, acceleration: number, seconds: number) {
  const horizon = Math.min(2, seconds);
  const distance = speed * seconds + acceleration * horizon * (seconds - horizon / 2);
  return Math.min(180, Math.max(40, distance));
}

function choose(route: DriveRoute, fix: Fix, anchor: Anchor | null, motion: Motion | null, expected: number) {
  const candidates: Projection[] = [];
  route.project(fix, candidates);
  const ranked = [];
  for (const p of candidates) {
    const deviation = anchor ? Math.abs(p.alongM - anchor.alongM - expected) : 0;
    const heading = fix.heading === undefined ? 0 : Math.abs(angle(p.bearing - fix.heading));
    const yaw = anchor && motion ? Math.abs(angle(p.bearing - anchor.bearing - motion.yaw)) : 0;
    if (heading > 65 || yaw > 50 || deviation > 20 + expected * 0.3) continue;
    ranked.push({ p, score: p.nearestM + deviation * 0.6 + heading / 5 + yaw / 4 });
  }
  ranked.sort((a, b) => a.score - b.score);
  const first = ranked[0];
  if (!first || ranked.some(r => Math.abs(r.p.alongM - first.p.alongM) > 40 && r.score - first.score < 10)) {
    return null;
  }
  return first.p;
}

export class Rehearsal {
  private readonly marks: Bend[];
  private anchor: Anchor | null = null;
  private consumed = -1;
  private events: Event[] = [];
  private held = 0;
  private pairs = 0;
  private sensorPairs = 0;
  private busyUntil = 0;

  constructor(private route: DriveRoute, private seconds: 4 | 6 | 9 = 6) {
    this.marks = bends(route);
  }

  reset() { this.anchor = null; this.busyUntil = 0; }

  report() {
    return { events: this.events.slice(), held: this.held, pairs: this.pairs, sensorPairs: this.sensorPairs };
  }

  observe(fix: Fix, now: number, motion: Motion | null, elapsedMs = fix.tick) {
    const prev = this.anchor;
    const speed = fix.speed;
    if (!goodPosition(fix) || speed === null || !Number.isFinite(speed) || speed < 1.5 ||
        now < fix.tick || now - fix.tick > 3000 ||
        (prev && (fix.utcMs <= prev.utcMs || fix.tick <= prev.tick))) {
      this.held++;
      this.reset();
      return;
    }
    const anchor = prev && fix.tick - prev.tick <= 3000 && fix.utcMs - prev.utcMs <= 3000 ? prev : null;
    const dt = anchor ? (fix.tick - anchor.tick) / 1000 : 0;
    const expected = anchor ? (speed + anchor.speed) * dt / 2 : 0;
    const selected = choose(this.route, fix, anchor, motion, expected);
    if (!selected || (anchor && selected.alongM <= anchor.alongM + 0.5)) {
      this.held++;
      this.reset();
      return;
    }
    const change = anchor ? (speed - anchor.speed) / dt : 0;
    const acceleration = motion && change * motion.acceleration > 0
      ? Math.sign(change) * Math.min(2, Math.abs(change), Math.abs(motion.acceleration)) : 0;
    const lead = estimateLead(speed, acceleration, this.seconds);
    this.anchor = { ...selected, tick: fix.tick, utcMs: fix.utcMs, speed, lead };
    if (!anchor) {
      // At session start or re-acquisition, an inside-threshold landmark is gone
      // even if braking later shrinks the lead and moves it outside again.
      for (const m of this.marks) {
        if (Math.round(m.at - selected.alongM) > Math.round(lead)) break;
        this.consumed = Math.max(this.consumed, m.at);
      }
      return;
    }
    this.pairs++;
    if (motion) this.sensorPairs++;
    // A lost crossing is never replayed on acquisition. Once evaluated, even a
    // skipped landmark cannot produce another event during this drive.
    const mark = this.marks.find(m => m.at > selected.alongM && m.at > this.consumed);
    if (!mark || Math.round(mark.at - anchor.alongM) <= Math.round(anchor.lead) ||
        Math.round(mark.at - selected.alongM) > Math.round(lead)) return;
    this.consumed = mark.at;
    const remaining = mark.at - selected.alongM;
    // Budget 3.2 s for one short utterance plus 0.5 s of output latency.
    const budget = 3700;
    const available = 1000 * remaining / speed - (now - fix.tick);
    const late = available < budget || now < this.busyUntil;
    if (!late) this.busyUntil = now + budget;
    this.events.push({ ...mark, elapsedMs, remaining: Math.round(remaining), usedMotion: !!motion,
      braking: acceleration < -0.3, status: late ? '시간 부족' : '예고' });
    if (this.events.length > 100) this.events.shift();
  }
}

export type TrialReport = ReturnType<Rehearsal['report']>;
