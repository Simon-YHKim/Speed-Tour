import * as gps from '@/adapters/location';
import { watchMotion } from '@/adapters/motion';
import * as profile from '@/profile/store';
import * as store from '@/storage/sessions';
import * as catalog from '@/winding/catalog';
import { DriveController } from './controller';

jest.mock('@/adapters/motion', () => ({ watchMotion: jest.fn() }));

jest.mock('@/adapters/location', () => ({
  tickNow: jest.fn(), foreground: jest.fn(), gpsStatus: jest.fn(), watchDrive: jest.fn(), onForegroundChange: jest.fn(),
}));
jest.mock('@/storage/sessions', () => ({
  ...jest.requireActual('@/storage/sessions'), getActiveSession: jest.fn(), startRoadSession: jest.fn(), applyCheckpoint: jest.fn(),
  pauseSession: jest.fn(), resumeSession: jest.fn(), finishSession: jest.fn(), discardSession: jest.fn(),
}));
jest.mock('@/storage/tracePreference', () => ({ readTracePreference: async () => false }));
jest.mock('@/profile/store', () => ({ bindSessionVehicle: jest.fn(), clearSessionVehicle: jest.fn(), readSessionVehicle: jest.fn() }));

const params = { cmd: 'manual', venueId: 'SS1', direction: 'AB' };
const initial: store.RoadSession = {
  session_id: 'manual', venue_id: 'SS1', layout_id: 'SS1::road', direction: 'AB', mode: 'road', status: 'active',
  started_utc_ms: 100000, ended_utc_ms: null, elapsed_ms: 0, moving_ms: 0, stopped_ms: 0, unknown_ms: 0,
  elapsed_complete: 1, trace_opted_in: 0, revision: 0, distance_m: 0, last_tick_ms: null, clock_epoch_id: null, last_fix_utc_ms: null,
};
let tick: number, offset: number, row: store.RoadSession;
let callback: (sample: gps.Observation) => void;
let lifecycle: (active: boolean) => void;
const remove = jest.fn();
const drain = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  tick = 0; offset = 100000; row = { ...initial };
  jest.spyOn(Date, 'now').mockImplementation(() => offset + tick);
  jest.mocked(gps.tickNow).mockImplementation(() => tick);
  jest.mocked(gps.gpsStatus).mockResolvedValue({ granted: true, enabled: true });
  jest.mocked(gps.foreground).mockReturnValue(true);
  jest.mocked(gps.onForegroundChange).mockImplementation(fn => {
    lifecycle = fn; return { remove: jest.fn() };
  });
  jest.mocked(gps.watchDrive).mockImplementation(async receive => { callback = receive; return { remove }; });
  jest.mocked(store.getActiveSession).mockResolvedValue(null);
  jest.mocked(profile.bindSessionVehicle).mockResolvedValue(undefined);
  jest.mocked(profile.readSessionVehicle).mockResolvedValue({ id: 'original', name: '첫 차', kind: 'coupe' });
  jest.mocked(profile.clearSessionVehicle).mockResolvedValue(undefined);
  jest.mocked(store.startRoadSession).mockImplementation(async () => row);
  async function save(p: store.Checkpoint) {
    row = { ...row, revision: row.revision + 1, elapsed_ms: p.totals.elapsedMs, moving_ms: p.totals.movingMs,
      stopped_ms: p.totals.stoppedMs, unknown_ms: p.totals.unknownMs, clock_epoch_id: p.epoch, last_tick_ms: p.tick,
      last_fix_utc_ms: p.lastFixUtcMs, elapsed_complete: Number(p.complete) };
    return row;
  }
  for (const method of [store.applyCheckpoint, store.pauseSession, store.resumeSession]) jest.mocked(method).mockImplementation(save);
  jest.mocked(store.finishSession).mockImplementation(async (p, ended) => {
    await save(p); row = { ...row, status: 'completed', ended_utc_ms: ended }; return row;
  });
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
function sample(observed: number, speed: number | null) {
  callback({ utcMs: offset + observed, speed, lat: 0, lon: 0, accuracy: 4, source: 'device' });
}

it('only subscribes with one-drive consent and leaves a silent report after saving', async () => {
  const stop = jest.fn();
  jest.mocked(watchMotion).mockReturnValue({ remove: stop });
  const c = new DriveController();
  c.prepareTrial(params.cmd, 6);
  await c.enter(params); await drain();
  expect(watchMotion).toHaveBeenCalledTimes(1);
  expect(c.getSnapshot().report).toBeNull();
  sample(0, 0);
  lifecycle(false);
  expect(stop).toHaveBeenCalledTimes(1);
  lifecycle(true); await drain();
  expect(watchMotion).toHaveBeenCalledTimes(2);
  await c.pause();
  expect(stop).toHaveBeenCalledTimes(2);
  await c.resume(); await drain();
  expect(watchMotion).toHaveBeenCalledTimes(3);
  await c.pause();
  await c.finish();
  expect(c.getSnapshot().report).toMatchObject({ held: 1, events: [] });
  expect(stop).toHaveBeenCalledTimes(3);
});

it('rejects route-only starts and ignores expired or mismatched W04 commands', async () => {
  const c = new DriveController();
  expect(await c.enterFromRoute(params)).toBe('idle');
  c.prepareStart(params, Date.now() + 1000);
  expect(await c.enterFromRoute({ ...params, venueId: 'SS2' })).toBe('idle');
  tick = 1000;
  expect(await c.enterFromRoute(params)).toBe('idle');
  expect(store.startRoadSession).not.toHaveBeenCalled();
  c.prepareStart(params, Date.now() + 5000);
  row.started_utc_ms = Date.now();
  const enter = jest.spyOn(c, 'enter');
  expect(await Promise.all([c.enterFromRoute(params), c.enterFromRoute(params)])).toEqual(['live', 'live']);
  expect(enter).toHaveBeenCalledTimes(1);
  await c.pause(); await c.finish();
  expect(await c.enterFromRoute(params)).toBe('idle');
  expect(store.startRoadSession).toHaveBeenCalledTimes(1);
});

it('does not start a sensor via an unrelated or replayed route command', async () => {
  const c = new DriveController();
  c.prepareTrial('other-id', 6);
  await c.enter(params); await drain();
  expect(watchMotion).not.toHaveBeenCalled();
  await c.pause(); await c.finish();
  expect(c.getSnapshot().report).toBeNull();
});

it('keeps one session, watch and timer across duplicate entry and observer remounts', async () => {
  const c = new DriveController();
  await Promise.all([c.enter(params), c.enter(params)]);
  const off = c.subscribe(jest.fn()); off(); c.subscribe(jest.fn());
  await c.enter(); await drain();
  expect(store.startRoadSession).toHaveBeenCalledTimes(1);
  expect(gps.watchDrive).toHaveBeenCalledTimes(1);
  expect(profile.bindSessionVehicle).toHaveBeenCalledTimes(1);
  expect(c.getSnapshot().vehicleName).toBe('첫 차');
  expect(jest.getTimerCount()).toBe(1);
  // Delayed callbacks carry observations 3000 ms apart, even though delivered together.
  tick = 4000; sample(0, 2); sample(3000, 2);
  expect(c.getSnapshot().metrics?.totals).toMatchObject({ movingMs: 3000, unknownMs: 1000 });
  tick = 10000; jest.advanceTimersByTime(10000); await drain();
  expect(c.getSnapshot().metrics).toMatchObject({ speed: null, signal: 'waiting' });
  expect(store.applyCheckpoint).toHaveBeenCalledTimes(1);
  expect(store.applyCheckpoint).toHaveBeenCalledWith(expect.objectContaining({ tick: 10000 }), []);
  await Promise.all([c.pause(), c.pause()]);
  expect(remove).toHaveBeenCalledTimes(1);
  expect(store.pauseSession).toHaveBeenCalledTimes(1);
  tick = 14000;
  await c.resume(); await drain();
  expect(c.getSnapshot().metrics?.totals.stoppedMs).toBe(4000);
  expect(gps.watchDrive).toHaveBeenCalledTimes(2);
  await c.pause();
  await Promise.all([c.finish(), c.finish()]);
  expect(store.finishSession).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});

it('retries the exact first end command without extending rest or replacing its checkpoint', async () => {
  const c = new DriveController();
  await c.enter(params); await drain();
  tick = 4000;
  await c.pause();
  tick = 6000;
  jest.mocked(store.finishSession).mockRejectedValueOnce(new Error('disk full'));
  await expect(c.finish()).rejects.toThrow('disk full');
  const first = jest.mocked(store.finishSession).mock.calls[0];
  expect(first[1]).toBe(offset + 6000);
  tick = 36000;
  jest.advanceTimersByTime(30000); await drain();
  expect(store.applyCheckpoint).not.toHaveBeenCalled();
  await Promise.all([c.finish(), c.finish()]);
  expect(store.finishSession).toHaveBeenCalledTimes(2);
  expect(jest.mocked(store.finishSession).mock.calls[1]).toEqual(first);
});

it('removes a late native subscription before reacquiring, ignores old callbacks', async () => {
  const c = new DriveController();
  let ready!: () => void;
  let stale!: (sample: gps.Observation) => void;
  jest.mocked(gps.watchDrive).mockImplementationOnce(receive => {
    stale = receive;
    return new Promise(resolve => { ready = () => resolve({ remove }); });
  });
  await c.enter(params); await drain();
  lifecycle(false); lifecycle(true);
  expect(gps.watchDrive).toHaveBeenCalledTimes(1);
  ready(); await drain();
  expect(remove).toHaveBeenCalledTimes(1);
  expect(gps.watchDrive).toHaveBeenCalledTimes(2);
  stale({ utcMs: offset, speed: 42, lat: 0, lon: 0, accuracy: 4, source: 'device' });
  expect(c.getSnapshot().metrics?.speed).toBeNull();
});

it('preserves a confirmed exit across pause and a failed checkpoint for the journal result', async () => {
  const course = catalog.findCourse('SS1')!;
  const entry = { lat: 0, lon: 0, label: 'A' };
  const exit = { lat: 0, lon: 0.001, label: 'B' };
  jest.spyOn(catalog, 'findCourse').mockReturnValue({ ...course, entry, exit, route: [entry, exit] });
  const c = new DriveController();
  await c.enter(params); await drain();
  for (const lon of [0, 0.001, 0.001]) {
    callback({ utcMs: offset + tick, speed: 2, lat: 0, lon, accuracy: 4, source: 'device' });
    tick += 1000;
  }
  expect(c.getSnapshot().metrics?.suggestEnd).toBe(true);
  jest.mocked(store.pauseSession).mockRejectedValueOnce(new Error('write failed'));
  await expect(c.pause()).rejects.toThrow('write failed');
  expect(c.getSnapshot().metrics?.suggestEnd).toBe(false);
  expect(store.pauseSession).toHaveBeenCalledWith(expect.objectContaining({ endEvidence: 'arrival' }), []);
  await c.finish();
  expect(store.finishSession).toHaveBeenCalledWith(expect.objectContaining({ endEvidence: 'arrival' }), offset + tick, []);
});

it('seals clock corrections and out-of-order batches as unknown without a time or distance jump', async () => {
  const c = new DriveController();
  await c.enter(params); await drain();
  sample(0, 2); tick = 3000; sample(3000, 2);
  tick = 4000; offset -= 3600000; sample(4000, 2);
  expect(c.getSnapshot().metrics).toMatchObject({ speed: null, totals: { movingMs: 3000, elapsedMs: 4000 } });
  tick = 5000; sample(5000, 2);
  tick = 6000; sample(4500, 2);
  expect(c.getSnapshot().metrics).toMatchObject({ speed: null, distanceM: 0, totals: { unknownMs: 3000, elapsedMs: 6000 } });
});

it.each(['resume', 'finish'])('restores confirmed totals before %s and never counts the wall-clock gap', async choice => {
  const saved = { ...initial, moving_ms: 1000, elapsed_ms: 1000, clock_epoch_id: 'road/100000/old', last_tick_ms: 1000 };
  jest.mocked(store.getActiveSession).mockResolvedValue(saved);
  tick = 40000;
  const c = new DriveController();
  await c.enter();
  expect(c.getSnapshot()).toMatchObject({ phase: 'recovery', gapMs: 39000, savedUtc: 101000 });
  expect(profile.bindSessionVehicle).not.toHaveBeenCalled();
  expect(gps.watchDrive).not.toHaveBeenCalled();
  tick = 60000;
  if (choice === 'finish') {
    await c.finish();
    // The restart gap lies after the sealed end, so completeness and the checkpoint stay as stored.
    expect(store.finishSession).toHaveBeenCalledWith(expect.objectContaining({ complete: true, epoch: 'road/100000/old',
      tick: 1000, totals: expect.objectContaining({ elapsedMs: 1000 }) }), 101000, []);
  } else {
    await c.resume(); await drain();
    tick += 500; sample(tick, 0);
    expect(c.getSnapshot().metrics).toMatchObject({ speed: 0, complete: false, totals: { elapsedMs: 1500, unknownMs: 500 } });
  }
});

it('leaves cold entry without a manual start inert and blocks browse-only or unsupported starts', async () => {
  const c = new DriveController();
  expect(await c.enter()).toBe('idle');
  expect(await c.enter({ ...params, direction: 'BA' })).toBe('idle');
  expect(await c.enter({ ...params, venueId: 'missing' })).toBe('idle');
  expect(store.startRoadSession).not.toHaveBeenCalled();
  expect(gps.watchDrive).not.toHaveBeenCalled();
});

it('counts a fix whose timestamp leads the device clock at its arrival instead of dropping the stream', async () => {
  const c = new DriveController();
  await c.enter(params); await drain();
  tick = 1000; sample(1300, 2);
  tick = 2000; sample(2300, 2);
  expect(c.getSnapshot().metrics).toMatchObject({ speed: 7, totals: { elapsedMs: 2000 } });
});

it('marks the total incomplete when the wall clock jumps against the monotonic clock', async () => {
  const c = new DriveController();
  await c.enter(params); await drain();
  expect(c.getSnapshot().metrics?.complete).toBe(true);
  tick = 1000; offset += 5000; jest.advanceTimersByTime(1000);
  expect(c.getSnapshot().metrics?.complete).toBe(false);
});

it('reloads the latest journal after a stale discard so a retry targets its revision', async () => {
  const saved = { ...initial, clock_epoch_id: 'road/100000/old', last_tick_ms: 1000 };
  jest.mocked(store.getActiveSession).mockResolvedValue(saved);
  const c = new DriveController();
  await c.enter();
  jest.mocked(store.getActiveSession).mockResolvedValue({ ...saved, revision: 3 });
  jest.mocked(store.discardSession).mockRejectedValueOnce(new store.StaleCheckpoint());
  await expect(c.discard()).rejects.toBeInstanceOf(store.StaleCheckpoint);
  expect(c.getSnapshot()).toMatchObject({ phase: 'recovery', row: { revision: 3 } });
  expect(profile.clearSessionVehicle).not.toHaveBeenCalled();
  await c.discard();
  expect(store.discardSession).toHaveBeenLastCalledWith('manual', 3);
  expect(c.getSnapshot().phase).toBe('idle');
  // A discarded journal leaves no car behind on the driver card (Gemini Carbon review).
  expect(profile.clearSessionVehicle).toHaveBeenCalledWith('manual');
});

it('resolves a resume with the phase reached when the journal closed elsewhere', async () => {
  const c = new DriveController();
  await c.enter(params); await drain();
  await c.pause();
  jest.mocked(store.resumeSession).mockImplementationOnce(async () => ({ ...row, status: 'completed' as const }));
  expect(await c.resume()).toBe('done');
  expect(jest.getTimerCount()).toBe(0);
});

it('does not claim a preserved checkpoint when a stale pause finds no open journal', async () => {
  const c = new DriveController();
  await c.enter(params); await drain();
  jest.mocked(store.pauseSession).mockRejectedValueOnce(new store.StaleCheckpoint());
  await expect(c.pause()).rejects.toBeInstanceOf(store.StaleCheckpoint);
  expect(c.getSnapshot()).toMatchObject({ phase: 'idle', notice: '열린 일지가 없어요.' });
});

it('skips a fix stamped a clock tolerance ahead without dropping the normal fixes after it', async () => {
  const c = new DriveController();
  await c.enter(params); await drain();
  tick = 1000; sample(11000, 2);
  tick = 2000; sample(2000, 2);
  tick = 3000; sample(3000, 2);
  expect(c.getSnapshot().metrics).toMatchObject({ speed: 7, totals: { elapsedMs: 3000 } });
});

it('separates stored trace epochs even when a bad GPS fix lasts less than the gap threshold', async () => {
  row = { ...initial, trace_opted_in: 1 };
  const c = new DriveController();
  await c.enter(params); await drain();
  tick = 1000; sample(1000, 2);
  tick = 2000;
  callback({ utcMs: offset + tick, speed: 2, lat: 0, lon: 0, accuracy: 200, source: 'device' });
  tick = 3000; sample(3000, 2);
  await c.pause();
  const trace = jest.mocked(store.pauseSession).mock.lastCall?.[1];
  expect(trace).toHaveLength(2);
  expect(trace?.[1].epoch).not.toBe(trace?.[0].epoch);
});

it('stores trace only for fixes the recorder accepted', async () => {
  row = { ...initial, trace_opted_in: 1 };
  const c = new DriveController();
  await c.enter(params); await drain();
  tick = 1000; sample(1300, 2); sample(1600, 2); // distinct stamps placed at the same arrival tick
  await c.pause();
  expect(jest.mocked(store.pauseSession).mock.lastCall?.[1]).toHaveLength(1);
});
