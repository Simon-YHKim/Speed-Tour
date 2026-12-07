import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { sessionDatabase } from '../../tests/support/sessionDatabase';
import { emptyTotals } from '@/domain/drive';
import { getDatabase } from './database';
import { writeTracePreference } from './tracePreference';
import { applyCheckpoint, discardSession, finishSession, getActiveSession, interruptSession, lastSavedUtc,
  pauseSession, resumeSession, StaleCheckpoint, startRoadSession } from './sessions';

jest.mock('./database', () => ({ getDatabase: jest.fn() }));
let db, connection;
beforeEach(() => {
  ({ db, connection } = sessionDatabase());
  getDatabase.mockResolvedValue(connection);
});
afterEach(() => db.close());

const start = (id = 'cmd-1', traceOptedIn = false) => startRoadSession({
  sessionId: id, venueId: 'SS1', layoutId: 'SS1::road', direction: 'AB', startedUtcMs: 1000, traceOptedIn,
});
const point = (extra = {}) => ({ sessionId: 'cmd-1', revision: 0, eventKey: 'sample-5', tick: 5000, epoch: 'road/1000/test',
  activity: 'moving', lastFixUtcMs: 5900, totals: { ...emptyTotals(), elapsedMs: 5000, movingMs: 5000 },
  distanceM: 20, complete: true, ...extra });
const count = table => db.prepare('SELECT count(*) AS n FROM ' + table).get().n;

it('serializes starts, replays even a coalesced command after finish, and seals just one result', async () => {
  const rows = await Promise.all([start(), start(), start('cmd-2')]);
  expect(rows.map(r => r.session_id)).toEqual(['cmd-1', 'cmd-1', 'cmd-1']);
  const end = point({ eventKey: 'finish' });
  const [first, duplicate] = await Promise.all([finishSession(end, 6000), finishSession(end, 7000)]);
  expect(first).toEqual(duplicate);
  expect(first).toMatchObject({ revision: 1, ended_utc_ms: 6000, elapsed_ms: 5000, status: 'completed' });
  expect(lastSavedUtc(first)).toBe(6000);
  expect((await start('cmd-2')).status).toBe('completed');
  expect(await getActiveSession()).toBeNull();
  expect(count('sessions')).toBe(1);
  expect(count('laps')).toBe(0);
  expect(db.prepare("SELECT count(*) AS n FROM session_applied_event WHERE event_key='finish'").get().n).toBe(1);
});

it('rolls back the receipt on a missed conditional update and retries the transaction', async () => {
  await start();
  const transactions = jest.spyOn(connection, 'withExclusiveTransactionAsync');
  const run = connection.runAsync;
  const failOnce = jest.spyOn(connection, 'runAsync').mockImplementation(async (sql, ...params) => {
    if (sql.startsWith('UPDATE sessions SET elapsed_ms')) { failOnce.mockRestore(); return { changes: 0 }; }
    return run(sql, ...params);
  });
  expect((await applyCheckpoint(point())).revision).toBe(1);
  expect(transactions).toHaveBeenCalledTimes(2);
  expect(await applyCheckpoint(point())).toMatchObject({ revision: 1, distance_m: 20 });
  expect(count('session_applied_event')).toBe(1);
  await expect(applyCheckpoint(point({ eventKey: 'stale' }))).rejects.toThrow(StaleCheckpoint);
  expect(count('session_applied_event')).toBe(1);
});

it('retains the last good checkpoint on a failed finish, then saves the same command once', async () => {
  await start();
  const paused = await pauseSession(point());
  const resumed = await resumeSession(point({ eventKey: 'resume', revision: paused.revision }));
  const end = point({ revision: resumed.revision, eventKey: 'finish', totals: {
    elapsedMs: 8000, movingMs: 5000, stoppedMs: 3000, unknownMs: 0, lapCount: 0,
  } });
  db.exec("CREATE TEMP TRIGGER fail_save BEFORE INSERT ON session_checkpoint BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  await expect(finishSession(end, 9000)).rejects.toThrow('disk full');
  expect(await getActiveSession()).toMatchObject({ revision: 2, elapsed_ms: 5000, ended_utc_ms: null });
  db.exec('DROP TRIGGER fail_save');
  expect(await finishSession(end, 9000)).toMatchObject({ revision: 3, elapsed_ms: 8000, stopped_ms: 3000 });
});

it.each([[false, false], [true, false], [false, true], [true, true]])(
  'requires global (%s) and session (%s) consent, ignores mock traces, and respects revocation', async (global, session) => {
    await writeTracePreference(global);
    await start('cmd-1', session);
    const device = { source: 'device', epoch: 'road/1000/test', tick: 1, lat: 1, lon: 2, accuracy: 5 };
    await applyCheckpoint(point(), [device, { ...device, tick: 2, source: 'demo' }]);
    expect(count('trace_samples')).toBe(Number(global && session));
    await writeTracePreference(false);
    await writeTracePreference(true);
    await applyCheckpoint(point({ eventKey: 'later', revision: 1 }), [{ ...device, tick: 3 }]);
    expect(count('trace_samples')).toBe(Number(global && session));
    db.exec('PRAGMA foreign_keys=OFF');
    await discardSession('cmd-1', 2);
    for (const table of ['sessions', 'session_checkpoint', 'session_applied_event', 'trace_samples']) expect(count(table)).toBe(0);
  });

it('refuses inconsistent totals and preserves the incomplete flag on interruption', async () => {
  await start();
  await expect(applyCheckpoint(point({ totals: { ...emptyTotals(), elapsedMs: 42 } }))).rejects.toThrow();
  expect(await getActiveSession()).toMatchObject({ revision: 0, elapsed_ms: 0 });
  await applyCheckpoint(point({ complete: false }));
  const row = await interruptSession(point({ revision: 1, eventKey: 'interrupt' }), 7000);
  expect(row).toMatchObject({ status: 'interrupted', elapsed_complete: 0, ended_utc_ms: 7000 });
  expect(row.elapsed_ms).toBe(row.moving_ms + row.stopped_ms + row.unknown_ms);
});
