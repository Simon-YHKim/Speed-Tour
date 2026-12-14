import * as gps from '@/adapters/location';
import { watchMotion } from '@/adapters/motion';
import { MotionWindow } from '@/codriver/motion';
import { Rehearsal, type TrialReport } from '@/codriver/rehearsal';
import { DriveRecorder, emptyTotals, goodPosition, type DriveSummary } from '@/domain/drive';
import { DriveRoute } from '@/domain/drive/route';
import { bindSessionVehicle, clearSessionVehicle, readSessionVehicle } from '@/profile/store';
import * as store from '@/storage/sessions';
import { readTracePreference } from '@/storage/tracePreference';
import { findCourse, isBrowseOnly, selectDirection, type WindingCourse } from '@/winding/catalog';

export type Phase = 'idle' | 'live' | 'rest' | 'recovery' | 'done';
type Command = { venueId?: string; cmd?: string; direction?: string };
type ViewState = {
  vehicleName?: string;
  pendingEndedAt: number | null;
  report: TrialReport | null;
  phase: Phase; row: store.RoadSession | null; course?: WindingCourse;
  metrics: ReturnType<DriveRecorder['snapshot']> | null;
  savedUtc: number | null; gapMs: number | null; notice: string; pausedAt: number | null;
};
const initial: ViewState = { phase: 'idle', row: null, metrics: null, savedUtc: null, gapMs: null, pendingEndedAt: null,
  notice: '', pausedAt: null, report: null };

function summary(row: store.RoadSession, recovered: boolean): DriveSummary {
  return { totals: { ...emptyTotals(), elapsedMs: row.elapsed_ms, movingMs: row.moving_ms,
    stoppedMs: row.stopped_ms, unknownMs: row.unknown_ms }, distanceM: row.distance_m,
    complete: !recovered && !!row.elapsed_complete };
}

/** Owns the process-local epoch, recorder and subscription. Screens only attach observers.
 * Command ordering also ensures a checkpoint in flight cannot overtake pause or finish. */
export class DriveController {
  private state = initial;
  private listeners = new Set<() => void>();
  private recorder: DriveRecorder | null = null;
  private pendingFinish?: { point: store.Checkpoint; endedAt: number };
  private arrivedBeforePause = false;
  private commands: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private watchQueue: Promise<void> = Promise.resolve();
  private subscription?: { remove(): void };
  private lifecycle?: { remove(): void };
  private timer?: ReturnType<typeof setInterval>;
  private checkpointDue = 0;
  private writing = false;
  private offset = 0;
  private epoch = '';
  private sequence = 0;
  private traces: store.TraceSample[] = [];
  private epochStart = 0;
  private lastObservationUtc: number | null = null;
  private requested?: { cmd: string; seconds: 4 | 6 | 9 };
  private prepared?: Required<Command> & { expiresAt: number; starting?: Promise<Phase> };
  private trial?: Rehearsal;
  private motion = new MotionWindow();
  private motionSub?: { remove(): void };
  private lastTrialTick?: number;

  // Deliberately absent from the URL and the database. Only a fresh Ready-screen
  // command can enable motion capture for the lifetime of this one journal.
  prepareTrial(cmd: string, seconds: 4 | 6 | 9) {
    this.requested = { cmd, seconds };
  }
  /** A URL can reopen a journal, but only a manual start with a fresh W04 fix can create one. */
  prepareStart(command: Required<Command>, expiresAt: number) {
    this.prepared = { ...command, expiresAt };
  }
  async enterFromRoute(input: Command) {
    const ready = this.prepared;
    if (!ready || ready.cmd !== input.cmd || ready.venueId !== input.venueId || ready.direction !== input.direction ||
      Date.now() >= ready.expiresAt || !gps.foreground()) return this.enter();
    // React may redeliver the same route before the first storage operation resolves.
    ready.starting ??= this.enter(input);
    try {
      const phase = await ready.starting;
      if (this.prepared === ready) this.prepared = undefined;
      return phase;
    } catch (error) {
      ready.starting = undefined;
      throw error;
    }
  }
  private resetTrial() {
    this.trial?.reset();
    this.motion.reset();
    this.lastTrialTick = undefined;
  }

  subscribe = (notify: () => void) => { this.listeners.add(notify); return () => { this.listeners.delete(notify); }; };
  getSnapshot = () => this.state;
  private publish(update: Partial<ViewState> = {}) {
    this.state = { ...this.state, ...update };
    for (const notify of this.listeners) notify();
  }
  private queue<T>(work: () => Promise<T>) {
    const op = this.commands.then(work);
    this.commands = op.catch(() => {});
    return op;
  }
  private newEpoch(tick: number) {
    this.resetTrial();
    this.offset = Date.now() - gps.tickNow();
    this.epochStart = tick;
    this.epoch = `road/${this.offset}/${Math.random().toString(36).slice(2)}`;
    this.lastObservationUtc = null;
  }
  private clock(tick: number) {
    if (Math.abs(Date.now() - tick - this.offset) < 1000) return true;
    // A suspended monotonic clock or a wall-clock step hides time this process never observed.
    this.recorder?.disconnect(tick);
    this.recorder?.markIncomplete();
    this.newEpoch(tick);
    return false;
  }
  private refresh(tick = gps.tickNow()) {
    if (!this.recorder || this.state.phase === 'recovery') return;
    this.clock(tick);
    this.publish({ metrics: this.recorder.snapshot(tick) });
  }
  private stopWatch() {
    this.generation++;
    this.motionSub?.remove();
    this.motionSub = undefined;
    this.resetTrial();
    this.subscription?.remove();
    this.subscription = undefined;
  }
  private observe() {
    this.stopWatch();
    if (!gps.foreground() || this.state.phase !== 'live') return;
    const run = this.generation;
    const current = () => this.generation === run && this.state.phase === 'live';
    const lost = () => {
      if (!current()) return;
      this.resetTrial();
      const tick = gps.tickNow();
      this.recorder?.disconnect(tick);
      this.refresh(tick);
    };
    // If native creation is still pending, wait for its stale handle to be removed.
    this.watchQueue = this.watchQueue.then(async () => {
      if (!current()) return;
      const status = await gps.gpsStatus();
      if (!current()) return;
      if (!status.granted || !status.enabled) { lost(); return; }
      const sub = await gps.watchDrive(raw => {
        if (!current() || !this.recorder) return;
        const now = gps.tickNow();
        if (!this.clock(now) || !Number.isSafeInteger(raw.utcMs)) { this.refresh(now); return; }
        // A stamp within the clock tolerance ahead of this device counts at its arrival. One further
        // ahead cannot be placed on this timeline: skip it without letting it reorder later fixes.
        const lead = raw.utcMs - this.offset - now;
        if (lead >= 1000) { this.refresh(now); return; }
        const tick = Math.min(raw.utcMs - this.offset, now);
        if (tick < this.epochStart || (this.lastObservationUtc !== null && raw.utcMs < this.lastObservationUtc)) {
          lost(); return;
        }
        if (raw.utcMs === this.lastObservationUtc) return;
        this.lastObservationUtc = raw.utcMs;
        const fix = { ...raw, tick };
        if (!this.recorder.observe(fix)) { this.resetTrial(); this.refresh(now); return; }
        if (this.trial) {
          const motion = this.lastTrialTick === undefined ? null : this.motion.read(this.lastTrialTick, tick);
          this.trial.observe(fix, now, motion, this.recorder.snapshot(tick).totals.elapsedMs);
          this.lastTrialTick = tick;
        }
        if (this.state.row?.trace_opted_in && goodPosition(fix)) {
          // Keep the in-memory retry buffer bounded during prolonged storage failure.
          if (this.traces.length >= 600) this.traces.shift();
          // A brief permission interruption or rejected GPS fix can last less than maxGapMs.
          // Keep these portions separate in the optional journal trace as well.
          const { traceSegment } = this.recorder.snapshot(tick);
          this.traces.push({ ...fix, epoch: traceSegment ? this.epoch + '/' + traceSegment : this.epoch });
        }
        this.refresh(now);
      }, lost);
      if (!current()) { sub.remove(); return; }
      this.subscription = sub;
      if (this.trial) this.motionSub = watchMotion(frame => {
        if (current()) this.motion.push(frame, gps.tickNow());
      });
    }).catch(lost);
  }
  private stopResources() {
    this.stopWatch();
    clearInterval(this.timer);
    this.timer = undefined;
    this.lifecycle?.remove();
    this.lifecycle = undefined;
  }
  private startResources() {
    this.stopResources();
    this.lifecycle = gps.onForegroundChange(active => {
      if (active) this.observe();
      else {
        this.stopWatch();
        this.recorder?.disconnect(gps.tickNow());
        this.scheduleCheckpoint();
      }
    });
    this.checkpointDue = gps.tickNow() + 10000;
    this.timer = setInterval(() => {
      const tick = gps.tickNow();
      this.refresh(tick);
      if (tick >= this.checkpointDue) this.scheduleCheckpoint();
    }, 1000);
    this.observe();
  }
  private scheduleCheckpoint() {
    if (this.writing) return;
    this.writing = true;
    this.checkpointDue = gps.tickNow() + 10000;
    void this.queue(async () => {
      if (!this.pendingFinish && (this.state.phase === 'live' || this.state.phase === 'rest')) await this.save('checkpoint');
    }).catch(() => this.publish({ notice: '체크포인트 저장 실패 · 다시 시도합니다.' }))
      .finally(() => { this.writing = false; });
  }

  private attach(row: store.RoadSession, recovered: boolean, tick: number, seconds?: 4 | 6 | 9) {
    if (row.mode !== 'road') throw new Error('다른 주행 기록이 열려 있어요.');
    this.stopResources();
    const course = findCourse(row.venue_id);
    this.pendingFinish = undefined;
    const reverse = row.direction === 'BA';
    const points = course?.route ?? [];
    this.traces = [];
    this.arrivedBeforePause = false;
    this.newEpoch(tick);
    this.recorder = new DriveRecorder(tick, summary(row, recovered), new DriveRoute(
      reverse ? [...points].reverse() : points, course ? selectDirection(course, row.direction).exit : null));
    this.trial = !recovered && seconds && points.length >= 3 && !reverse
      ? new Rehearsal(this.recorder.route, seconds) : undefined;
    const savedUtc = store.lastSavedUtc(row);
    this.publish({ ...initial, row, course, phase: recovered ? 'recovery' : 'live', savedUtc,
      vehicleName: undefined,
      gapMs: recovered && Date.now() >= savedUtc ? Date.now() - savedUtc : null, metrics: this.recorder.snapshot(tick) });
    // Attach the primary vehicle once. A recovered journal only reads its existing snapshot.
    const bound = recovered ? Promise.resolve() : bindSessionVehicle(row.session_id);
    void bound.then(() => readSessionVehicle(row.session_id)).then(car => {
      if (car && this.state.row?.session_id === row.session_id) this.publish({ vehicleName: car.name });
    }).catch(() => undefined);
    if (!recovered) this.startResources();
  }
  enter(input: Command = {}) {
    return this.queue(async () => {
      const request = input.cmd && this.requested?.cmd === input.cmd ? this.requested : undefined;
      if (input.cmd) this.requested = undefined;
      const owned = this.state.row?.status === 'active' ? this.state.row : null;
      const active = owned ?? await store.getActiveSession();
      const course = findCourse(input.venueId);
      if (!input.cmd || !course || isBrowseOnly(course) || !course.layoutId ||
        input.direction !== selectDirection(course, input.direction).direction || input.cmd === active?.session_id) {
        if (!active) return 'idle';
        if (!owned) this.attach(active, true, gps.tickNow());
        return this.state.phase;
      }

      // Register even a second, distinct W04 command against the open journal.
      // A redelivery of that command after finish must still return its original session.
      const tick = gps.tickNow();
      const startedUtcMs = Date.now();
      const saved = await store.startRoadSession({ sessionId: input.cmd, venueId: course.id,
        layoutId: course.layoutId, direction: input.direction, startedUtcMs,
        traceOptedIn: await readTracePreference().catch(() => false) });
      if (saved.status === 'active') {
        if (saved.session_id !== owned?.session_id) {
          this.attach(saved, saved.session_id !== input.cmd || saved.started_utc_ms !== startedUtcMs, tick, request?.seconds);
        }
      } else if (active) {
        if (!owned) this.attach(active, true, gps.tickNow());
      } else this.publish({ ...initial, row: saved, phase: 'done' });
      return this.state.phase;
    });
  }

  private async reload() {
    const latest = await store.getActiveSession();
    if (latest) this.attach(latest, true, gps.tickNow());
    else this.clear();
  }
  /** `seal` finishes a recovered journal at its last checkpoint: the stored totals, completeness
   * and checkpoint position stay exactly as saved, since the restart gap lies after the end. */
  private async save(kind: 'checkpoint' | 'pause' | 'resume' | 'finish', tick = gps.tickNow(), seal = false) {
    const row = this.state.row!;
    this.clock(tick);
    const m = this.recorder!.snapshot(tick);
    const traces = this.traces.slice();
    const stored = seal && row.clock_epoch_id !== null && row.last_tick_ms !== null;
    const point: store.Checkpoint = { sessionId: row.session_id, revision: row.revision,
      eventKey: kind === 'finish' ? 'finish' : `${this.epoch}/${kind}/${++this.sequence}`,
      epoch: stored ? row.clock_epoch_id! : this.epoch, tick: stored ? row.last_tick_ms! : tick,
      totals: m.totals, distanceM: m.distanceM, complete: seal ? !!row.elapsed_complete : m.complete,
      lastFixUtcMs: m.lastFixUtcMs ?? row.last_fix_utc_ms, activity: m.activity };
    // Pausing clears the HUD suggestion. Keep the observed arrival with the checkpoint.
    if (this.arrivedBeforePause || m.suggestEnd) point.endEvidence = 'arrival';
    else if (kind === 'finish') point.endEvidence = 'ended';
    let saved: store.RoadSession;
    try {
      if (kind === 'finish') {
        if (!this.pendingFinish) {
          this.stopResources();
          const endedAt = seal ? this.state.savedUtc! : Date.now();
          this.pendingFinish = { point, endedAt };
          this.publish({ pendingEndedAt: endedAt, metrics: m });
        }
        saved = await store.finishSession(this.pendingFinish.point, this.pendingFinish.endedAt, traces);
      } else if (kind === 'pause') saved = await store.pauseSession(point, traces);
      else if (kind === 'resume') saved = await store.resumeSession(point, traces);
      else saved = await store.applyCheckpoint(point, traces);
    } catch (error) {
      if (error instanceof store.StaleCheckpoint) await this.reload();
      throw error;
    }
    if (traces.length) {
      const acknowledged = new Set(traces);
      this.traces = this.traces.filter(fix => !acknowledged.has(fix));
    }
    this.pendingFinish = undefined;
    this.publish({ row: saved, savedUtc: store.lastSavedUtc(saved), notice: '', pendingEndedAt: null });
    if (saved.status !== 'active') {
      this.stopResources();
      this.traces = [];
      this.recorder = null;
      this.publish({ phase: 'done', metrics: null, report: this.trial?.report() ?? null });
      this.trial = undefined;
    }
    return saved;
  }
  pause() {
    return this.queue(async () => {
      if (this.state.phase !== 'live') return;
      const tick = gps.tickNow();
      this.stopWatch();
      this.arrivedBeforePause ||= this.recorder!.snapshot(tick).suggestEnd;
      this.recorder!.setPaused(true, tick);
      this.publish({ phase: 'rest', pausedAt: this.recorder!.snapshot(tick).totals.elapsedMs });
      this.refresh(tick);
      try { await this.save('pause', tick); }
      catch (error) {
        // A stale journal was reloaded (recovery) or is gone (idle); only a kept rest has a preserved checkpoint.
        const phase = this.state.phase as Phase;
        if (phase === 'rest') this.publish({ notice: '휴식 상태를 저장하지 못했어요. 마지막 체크포인트는 보존됐어요.' });
        else if (phase === 'idle') this.publish({ notice: '열린 일지가 없어요.' });
        throw error;
      }
    });
  }
  /** Resolves with the phase the journal actually reached; it is 'done' when it closed elsewhere. */
  resume() {
    return this.queue(async (): Promise<Phase> => {
      const phase = this.state.phase;
      if (phase !== 'recovery' && phase !== 'rest') return phase;
      const tick = gps.tickNow();
      if (phase === 'recovery') this.attach(this.state.row!, true, tick);
      await this.save('resume', tick);
      if (this.state.row?.status !== 'active') return this.state.phase;
      this.recorder!.setPaused(false, tick);
      this.publish({ phase: 'live', gapMs: null, pausedAt: null });
      this.refresh();
      this.startResources();
      return this.state.phase;
    });
  }
  finish() {
    return this.queue(async () => {
      if (this.state.phase === 'done') return this.state.row!.session_id;
      if (!['rest', 'recovery'].includes(this.state.phase)) throw new Error('정차 후 저장해 주세요.');
      const tick = gps.tickNow();
      // A cold "save to here" seals exactly the stored totals, including zero new time.
      const seal = this.state.phase === 'recovery';
      if (seal && !this.pendingFinish) this.attach(this.state.row!, true, tick);
      return (await this.save('finish', tick, seal)).session_id;
    });
  }
  discard() {
    return this.queue(async () => {
      const row = this.state.row;
      if (!row || row.status !== 'active' || this.state.phase === 'live') return;
      try { await store.discardSession(row.session_id, row.revision); }
      catch (error) {
        // Another writer moved the journal on; show its latest state so a retry targets it.
        if (error instanceof store.StaleCheckpoint) await this.reload();
        throw error;
      }
      void clearSessionVehicle(row.session_id).catch(() => undefined);
      this.clear();
    });
  }
  private clear() {
    this.stopResources();
    this.pendingFinish = undefined;
    this.trial = undefined;
    this.requested = undefined;
    this.prepared = undefined;
    this.recorder = null;
    this.arrivedBeforePause = false;
    this.traces = [];
    this.publish(initial);
  }
}
export const drive = new DriveController();
