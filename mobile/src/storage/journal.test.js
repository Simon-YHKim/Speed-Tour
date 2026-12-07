import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';

import { sessionDatabase } from '../../tests/support/sessionDatabase';
import { getDatabase } from './database';
import { deleteJournal, deleteJournalTrace, getJournal, listJournals, readJournalTrace,
  readSessionNote, writeSessionNote } from './journal';
import { applyCheckpoint, finishSession, interruptSession, pauseSession, startRoadSession } from './sessions';
import { writeTracePreference } from './tracePreference';

jest.mock('./database', () => ({ getDatabase: jest.fn() }));
let db;
beforeEach(() => {
  const fixture = sessionDatabase();
  db = fixture.db;
  db.exec('PRAGMA foreign_keys = OFF');
  getDatabase.mockResolvedValue({
    ...fixture.connection,
    getAllAsync: async (sql, ...params) => db.prepare(sql).all(...params),
  });
});
afterEach(() => db.close());

const start = (id, time = 1000, traceOptedIn = true) => startRoadSession({
  sessionId: id, venueId: 'SS1', layoutId: 'SS1::road', direction: 'AB', startedUtcMs: time, traceOptedIn,
});
const checkpoint = (sessionId, extra = {}) => ({
  sessionId, revision: 0, eventKey: 'finish', tick: 5000, epoch: 'road/1000/test',
  activity: 'moving', lastFixUtcMs: 6000, totals: { elapsedMs: 5000, movingMs: 4500, stoppedMs: 500, unknownMs: 0, lapCount: 0 },
  distanceM: 20, complete: true, ...extra,
});
const sample = (tick, epoch = 'road/1000/test') => ({ source: 'device', epoch, tick, lat: 1, lon: 2, accuracy: 5 });
const count = (table, id) => db.prepare(`SELECT count(*) AS n FROM ${table} WHERE session_id = ?`).get(id).n;

it('lists each sealed road session once in descending drive date, including legacy records', async () => {
  await start('old');
  await finishSession(checkpoint('old'), 6000);
  await start('new', 8000);
  const point = checkpoint('new', { complete: false, endEvidence: 'ended' });
  await Promise.all([finishSession(point, 13000), finishSession(point, 14000)]);
  await start('active', 15000);
  expect(await getJournal('active')).toBeNull();
  expect(await listJournals()).toMatchObject([
    { session_id: 'new', courseName: '미시령 옛길', status: 'completed', outcome: 'early', elapsed_ms: 5000, distance_m: 20, elapsed_complete: 0 },
    { session_id: 'old', status: 'completed', outcome: null },
  ]);
  expect((await getJournal('new')).ended_utc_ms).toBe(13000);
});

it('updates and clears a memo without changing the saved measurements', async () => {
  const id = 'note';
  await start(id);
  const saved = await interruptSession(checkpoint(id), 6000);
  expect(await readSessionNote(id)).toBeNull();
  await writeSessionNote(id, '안개가 걷힌 뒤', 7000);
  await writeSessionNote(id, '정상 부근 전망', 8000);
  expect(await readSessionNote(id)).toBe('정상 부근 전망');
  expect(db.prepare('SELECT updated_utc_ms FROM session_note WHERE session_id = ?').get(id).updated_utc_ms).toBe(8000);
  expect(await getJournal(id)).toMatchObject(saved);
  await writeSessionNote(id, '  ', 9000);
  expect(await readSessionNote(id)).toBeNull();
  expect(await getJournal(id)).toMatchObject(saved);
});

it('shows stored consent after the setting is disabled and removes only the selected trace', async () => {
  const id = 'trace';
  await writeTracePreference(true);
  await start(id);
  await finishSession(checkpoint(id), 6000, [sample(1), sample(2), sample(9000), sample(1, 'road/20000/next')]);
  await writeTracePreference(false);
  await writeSessionNote(id, '메모', 7000);
  expect((await getJournal(id)).hasTrace).toBe(true);
  expect(await readJournalTrace(id)).toHaveLength(4);
  await deleteJournalTrace(id);
  expect(await readJournalTrace(id)).toEqual([]);
  expect(await getJournal(id)).toMatchObject({ hasTrace: false, elapsed_ms: 5000 });
  expect(await readSessionNote(id)).toBe('메모');
});

it('requires terminal state and per-session consent to expose precise samples', async () => {
  const id = 'revoked';
  await writeTracePreference(true);
  await start(id);
  await applyCheckpoint(checkpoint(id, { eventKey: 'checkpoint' }), [sample(1)]);
  expect(await readJournalTrace(id)).toEqual([]);
  await expect(deleteJournal(id)).rejects.toThrow();
  await expect(deleteJournalTrace(id)).rejects.toThrow();
  await expect(writeSessionNote(id, '활성', 6500)).rejects.toThrow();
  expect(count('trace_samples', id)).toBe(1);
  await writeTracePreference(false);
  await finishSession(checkpoint(id, { revision: 1 }), 7000);
  expect(await getJournal(id)).toMatchObject({ hasTrace: false, hasStoredTrace: true });
  expect(await readJournalTrace(id)).toEqual([]);
  await deleteJournalTrace(id);
  expect(count('trace_samples', id)).toBe(0);
});

it('rolls back all deletions on failure and removes every child without foreign keys', async () => {
  const id = 'delete';
  await writeTracePreference(true);
  await start(id);
  db.prepare("INSERT INTO codriver_checkpoint(session_id, pack_revision, layout_id, direction, pass_ordinal) VALUES (?, 'v1', 'SS1::road', 'AB', 1)").run(id);
  await pauseSession(checkpoint(id, { eventKey: 'pause', endEvidence: 'arrival' }), [sample(1)]);
  await finishSession(checkpoint(id, { revision: 1, endEvidence: 'ended' }), 6000);
  expect((await getJournal(id)).outcome).toBe('arrival');
  await writeSessionNote(id, '메모', 7000);
  const tables = ['sessions', 'session_note', 'trace_samples', 'session_checkpoint', 'codriver_checkpoint', 'session_applied_event'];
  db.exec("CREATE TEMP TRIGGER fail_delete BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  await expect(deleteJournal(id)).rejects.toThrow('disk full');
  for (const table of tables) expect(count(table, id)).toBeGreaterThan(0);
  db.exec('DROP TRIGGER fail_delete');
  await deleteJournal(id);
  await deleteJournal(id);
  for (const table of tables) expect(count(table, id)).toBe(0);
  await expect(writeSessionNote(id, '이미 삭제된 기록', 8000)).rejects.toThrow();
  expect(await listJournals()).toEqual([]);
});
