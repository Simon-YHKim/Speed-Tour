import * as gps from '@/adapters/location';
import { bindSessionVehicle } from '@/profile/store';
import { TrackRun, type Track } from './run';
import { beginCircuit, saveCircuit } from './storage';

export class CircuitSession {
  readonly run: TrackRun;
  private readonly origin = gps.tickNow();
  readonly id = 'track-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  private lastSaved = 0;
  private started = false;
  private terminalAt?: number;
  private finishTask?: Promise<void>;
  private watch?: { remove(): void };
  private generation = 0;
  private lastBoundary = '';
  paused = false;
  get closing() { return this.terminalAt !== undefined; }
  failed = false;
  get elapsed() { return this.terminalAt ?? Math.max(0, gps.tickNow() - this.origin); }

  constructor(track: Track, timed: boolean) {
    this.run = new TrackRun(track, timed);
  }

  async start() {
    if (this.started) return;
    await beginCircuit(this.id, this.run.track, this.run.timed, Date.now());
    this.started = true;
    void bindSessionVehicle(this.id).catch(() => undefined);
  }

  private async checkpoint(finished = false) {
    const { laps, start } = this.run.recorder;
    this.lastSaved = this.elapsed;
    this.lastBoundary = [start, laps.length].join('/');
    try {
      await saveCircuit({ id: this.id, elapsed: this.lastSaved, start, laps: laps.slice(), finished });
      this.failed = false;
    } catch {
      this.failed = true;
      this.lastBoundary = '';
      if (finished) throw new Error('세션을 저장하지 못했어요.');
    }
  }

  connect() {
    this.disconnect();
    if (!this.started || !gps.foreground() || this.paused || this.closing) return;
    const version = this.generation;
    const current = () => {
      if (version !== this.generation || this.paused || this.closing) return false;
      if (!gps.foreground()) { this.pause(false); return false; }
      return true;
    };
    const lost = () => { if (current()) this.run.loseSignal(); };
    void gps.watchDrive(sample => {
      if (!current()) return;
      this.run.observe(sample, this.elapsed, Date.now());
      const { start, laps } = this.run.recorder;
      if (this.lastBoundary !== [start, laps.length].join('/')) void this.checkpoint();
    }, lost).then(sub => {
      if (current()) this.watch = sub;
      else sub.remove();
    }).catch(lost);
  }

  private disconnect() {
    this.generation++;
    this.watch?.remove();
    this.watch = undefined;
    this.run.loseSignal();
  }

  update() {
    if (!this.started || this.closing) return;
    if (!gps.foreground()) { this.pause(false); return; }
    const elapsed = this.elapsed;
    if (this.run.fix && elapsed - this.run.fix.tick > 5000) this.run.loseSignal();
    if (elapsed - this.lastSaved >= 5000) void this.checkpoint();
  }

  pause(pit: boolean) {
    if (!this.started || this.closing || this.paused) return;
    this.paused = true;
    this.disconnect();
    this.run.boundary(this.elapsed, pit ? 'pitEnter' : 'interrupt');
    void this.checkpoint();
  }

  resume() {
    if (this.closing || !gps.foreground()) return;
    this.paused = false;
    this.connect();
  }

  finish(): Promise<void> {
    if (!this.started) return Promise.reject(new Error('시작 전인 세션이에요.'));
    if (this.finishTask) return this.finishTask;
    if (!this.closing) {
      this.terminalAt = this.elapsed;
      this.paused = true;
      this.disconnect();
      this.run.boundary(this.terminalAt, 'stop');
    }
    this.finishTask = this.checkpoint(true).catch(error => {
      this.finishTask = undefined;
      throw error;
    });
    return this.finishTask;
  }
}
