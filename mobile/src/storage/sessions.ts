import { dataVersion } from '@/data/generated/winding.json';
import type { Activity, DriveSummary, Fix } from '@/domain/drive';
import { getDatabase } from './database';
import { RevisionConflict, writeTransaction, type Transaction } from './sessionWriter';

export type RoadSession = {
  session_id: string; mode: string; venue_id: string | null; layout_id: string | null; direction: string | null;
  status: 'active' | 'completed' | 'interrupted'; started_utc_ms: number; ended_utc_ms: number | null;
  revision: number; elapsed_ms: number; moving_ms: number; stopped_ms: number; unknown_ms: number;
  distance_m: number; elapsed_complete: number; trace_opted_in: number;
  clock_epoch_id: string | null; last_tick_ms: number | null; last_fix_utc_ms: number | null;
};

const select = `SELECT s.*, c.clock_epoch_id, c.last_tick_ms, c.last_fix_utc_ms FROM sessions s
  LEFT JOIN session_checkpoint c ON c.session_id = s.session_id`;
const byId = (db: Transaction, id: string) => db.getFirstAsync<RoadSession>(select + ' WHERE s.session_id = ?', id);
const active = (db: Transaction) => db.getFirstAsync<RoadSession>(select + " WHERE s.status = 'active'");
export async function getActiveSession() { return active(await getDatabase()); }

export function lastSavedUtc(row: RoadSession) {
  const origin = row.clock_epoch_id?.match(/^road\/(-?\d+)\//);
  return origin && row.last_tick_ms !== null ? Number(origin[1]) + row.last_tick_ms :
    row.last_fix_utc_ms ?? row.started_utc_ms;
}

export type StartRoad = {
  sessionId: string; venueId: string; layoutId: string; direction: string; startedUtcMs: number; traceOptedIn: boolean;
};
export function startRoadSession(input: StartRoad) {
  return writeTransaction(async tx => {
    const key = `start/${input.sessionId}`;
    const seen = await byId(tx, input.sessionId) ?? await tx.getFirstAsync<RoadSession>(
      select + ' JOIN session_applied_event e ON e.session_id = s.session_id WHERE e.event_key = ?', key);
    if (seen) return seen;
    const existing = await active(tx);
    if (existing?.mode === 'circuit') throw new Error('서킷 세션이 열려 있어요.');
    if (existing) {
      await tx.runAsync(`INSERT INTO session_applied_event(session_id, event_key) VALUES (?, ?)
        ON CONFLICT(session_id,event_key) DO NOTHING`, existing.session_id, key);
      return existing;
    }
    await tx.runAsync(`INSERT INTO sessions
      (session_id, mode, venue_id, layout_id, layout_version, direction, started_utc_ms, trace_opted_in)
      SELECT ?, 'road', ?, ?, ?, ?, ?, trace_enabled * ? FROM preferences WHERE singleton = 1`,
    input.sessionId, input.venueId, input.layoutId, dataVersion, input.direction, input.startedUtcMs, Number(input.traceOptedIn));
    const row = await byId(tx, input.sessionId);
    if (!row) throw new Error('일지를 시작할 수 없어요.');
    return row;
  });
}

export const roadEndEvent = { arrival: 'result/arrival', ended: 'result/ended' } as const;

export type Checkpoint = DriveSummary & {
  sessionId: string; revision: number; eventKey: string; epoch: string; tick: number;
  lastFixUtcMs: number | null; activity: Activity; endEvidence?: keyof typeof roadEndEvent;
};
export type TraceSample = Pick<Fix, 'source' | 'tick' | 'lat' | 'lon' | 'accuracy'> & { epoch: string };

/** An absolute snapshot belongs to exactly one base revision. A newer writer must be
 * recovered before this process can publish another snapshot. */
export class StaleCheckpoint extends Error {}

function commit(point: Checkpoint, status: RoadSession['status'], endedUtcMs: number | null, traces: readonly TraceSample[] = []) {
  return writeTransaction(async tx => {
    const row = await byId(tx, point.sessionId);
    if (!row || row.mode !== 'road') throw new StaleCheckpoint('와인딩 일지를 찾을 수 없어요.');
    if (row.status !== 'active') return row;
    const receipt = await tx.runAsync(`INSERT INTO session_applied_event(session_id, event_key) VALUES (?, ?)
      ON CONFLICT(session_id,event_key) DO NOTHING`, point.sessionId, point.eventKey);
    if (!receipt.changes) return row;
    if (row.revision !== point.revision) throw new StaleCheckpoint('저장된 일지를 다시 확인해 주세요.');
    if (point.endEvidence) {
      await tx.runAsync(`INSERT INTO session_applied_event(session_id, event_key) VALUES (?, ?)
        ON CONFLICT(session_id,event_key) DO NOTHING`, point.sessionId, roadEndEvent[point.endEvidence]);
    }
    if (row.trace_opted_in) {
      for (const fix of traces) {
        if (fix.source !== 'device') continue;
        await tx.runAsync(`INSERT INTO trace_samples(session_id, clock_epoch_id, tick_ms, lat, lon, accuracy_m)
          SELECT ?, ?, ?, ?, ?, ? FROM preferences WHERE singleton = 1 AND trace_enabled = 1
          ON CONFLICT(session_id,clock_epoch_id,tick_ms) DO NOTHING`,
        point.sessionId, fix.epoch, fix.tick, fix.lat, fix.lon, fix.accuracy);
      }
    }
    const t = point.totals;
    const updated = await tx.runAsync(`UPDATE sessions SET elapsed_ms = ?, moving_ms = ?, stopped_ms = ?,
      unknown_ms = ?, distance_m = ?, elapsed_complete = MIN(elapsed_complete, ?), status = ?, ended_utc_ms = ?, revision = revision + 1
      WHERE session_id = ? AND revision = ? AND status = 'active'`,
    t.elapsedMs, t.movingMs, t.stoppedMs, t.unknownMs, point.distanceM, Number(point.complete),
    status, endedUtcMs, point.sessionId, row.revision);
    if (updated.changes !== 1) throw new RevisionConflict();
    await tx.runAsync(`INSERT INTO session_checkpoint(session_id, clock_epoch_id, last_tick_ms, last_fix_utc_ms, activity_state)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET clock_epoch_id = excluded.clock_epoch_id,
      last_tick_ms = excluded.last_tick_ms, last_fix_utc_ms = excluded.last_fix_utc_ms, activity_state = excluded.activity_state`,
    point.sessionId, point.epoch, point.tick, point.lastFixUtcMs, point.activity);
    return (await byId(tx, point.sessionId))!;
  });
}
export const applyCheckpoint = (point: Checkpoint, traces?: readonly TraceSample[]) => commit(point, 'active', null, traces);
export const pauseSession = (point: Checkpoint, traces?: readonly TraceSample[]) => applyCheckpoint({ ...point, activity: 'stopped' }, traces);
export const resumeSession = (point: Checkpoint, traces?: readonly TraceSample[]) => applyCheckpoint({ ...point, activity: 'unknown' }, traces);
export const finishSession = (point: Checkpoint, endedUtcMs: number, traces?: readonly TraceSample[]) => commit(point, 'completed', endedUtcMs, traces);
export const interruptSession = (point: Checkpoint, endedUtcMs: number) => commit(point, 'interrupted', endedUtcMs);

export function discardSession(id: string, revision: number) {
  return writeTransaction(async tx => {
    const row = await byId(tx, id);
    if (!row) return;
    if (row.status !== 'active' || row.mode !== 'road' || row.revision !== revision) throw new StaleCheckpoint();
    // Expo opens a separate connection for the transaction. Delete children explicitly
    // as foreign_keys set on the migration connection need not carry over.
    for (const table of ['session_note', 'trace_samples', 'session_checkpoint', 'codriver_checkpoint', 'session_applied_event']) {
      await tx.runAsync(`DELETE FROM ${table} WHERE session_id = ?`, id);
    }
    const removed = await tx.runAsync("DELETE FROM sessions WHERE session_id = ? AND revision = ? AND status = 'active'", id, revision);
    if (!removed.changes) throw new RevisionConflict();
  });
}
