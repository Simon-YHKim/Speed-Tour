import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { trackFor } from '@/archive/catalog';
import { getDatabase } from '@/storage/database';
import { startRoadSession } from '@/storage/sessions';
import { sessionDatabase } from '../../tests/support/sessionDatabase';
import { beginCircuit, circuitHistory, saveCircuit, sealInterrupted } from './storage';

jest.mock('@/storage/database', () => ({ getDatabase: jest.fn() }));
let db;
const track = trackFor('KR-INJE', 'KR-INJE::full');
const lap = { start: 12000, end: 124000, lapIndex: 1, reason: 'REFERENCE' };
const state = { id: 'test', elapsed: 125000, start: lap.end, laps: [lap] };

beforeEach(() => {
  const mem = sessionDatabase();
  db = mem.db;
  getDatabase.mockResolvedValue({ ...mem.connection, getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args) });
});
afterEach(() => db.close());

it('checkpoints once, keeps the interrupted lap and never promotes a reference', async () => {
  await beginCircuit('test', track, true, 100000);
  await saveCircuit(state);
  await saveCircuit(state);
  await sealInterrupted('test', 1);
  const [row] = await circuitHistory();
  expect(row).toMatchObject({ status: 'interrupted', elapsed_ms: 125000, ended_utc_ms: 225000 });
  expect(row.laps.map(l => [l.reason, l.duration_ms])).toEqual([['REFERENCE',112000],['INTERRUPTED',null]]);
  expect(db.prepare('SELECT * FROM personal_bests').all()).toEqual([]);
  await expect(saveCircuit({ ...state, elapsed: 200000 })).rejects.toThrow();
});

it('rejects conflicting sessions and rolls back invalid lap writes', async () => {
  await beginCircuit('test', track, false, 100000);
  await expect(beginCircuit('duplicate', track, true, 100000)).rejects.toThrow();
  await expect(startRoadSession({ sessionId:'road', venueId:'SS1', layoutId:'SS1::road', direction:'AB',
    startedUtcMs:100001, traceOptedIn:false })).rejects.toThrow();
  await expect(saveCircuit(state)).rejects.toThrow();
  await saveCircuit({ ...state, start: null, laps: [], finished: true });
  expect((await circuitHistory())[0]).toMatchObject({ status: 'completed', laps: [], gate_id: null });
});

it('keeps signal gaps and pit entries as separate excluded lap reasons', async () => {
  await beginCircuit('test', track, true, 100000);
  await saveCircuit({ ...state, elapsed: 180000, start: null, finished: true, laps: [
    { ...lap, reason: 'GAP' },
    { start: 142000, end: 165000, lapIndex: 2, reason: 'IN_LAP' },
  ] });
  const [row] = await circuitHistory();
  expect(row.laps.map(l => l.reason)).toEqual(['GAP', 'IN_LAP']);
  expect(db.prepare('SELECT * FROM laps WHERE pb_eligible=1').all()).toEqual([]);
});

it('guards an obsolete recovery screen and prevents fabricated gate selection', async () => {
  await expect(beginCircuit('south', { ...track, id:'KR-INJE::south' }, true, 10000)).rejects.toThrow();
  await beginCircuit('test', track, true, 100000);
  await saveCircuit(state);
  await expect(sealInterrupted('test', 0)).rejects.toThrow();
  expect((await circuitHistory())[0].status).toBe('active');
});
