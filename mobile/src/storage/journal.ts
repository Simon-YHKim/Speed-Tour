import { getWindingCourse } from '@/data/winding';
import type { Coordinate } from '@/geo/nearby';
import { clearSessionVehicle } from '@/profile/store';

import { getDatabase } from './database';
import { RevisionConflict, writeTransaction, type Transaction } from './sessionWriter';
import { roadEndEvent, type RoadSession } from './sessions';

type JournalRow = Omit<RoadSession, 'status'> & {
  status: 'completed' | 'interrupted';
  outcome: 'arrival' | 'early' | null;
  has_trace: 0 | 1;
};
export type Journal = Omit<JournalRow, 'has_trace'> & {
  visitOrdinal?: number; courseName: string; hasTrace: boolean; hasStoredTrace: boolean;
};
export type JournalTraceSample = Coordinate & { clock_epoch_id: string; tick_ms: number; accuracy_m: number | null };

const terminalRoad = "s.mode = 'road' AND s.source = 'device' AND s.status IN ('completed', 'interrupted')";
const select = `SELECT s.*, c.clock_epoch_id, c.last_tick_ms, c.last_fix_utc_ms,
  CASE WHEN s.status = 'interrupted' THEN 'early'
    WHEN EXISTS (SELECT 1 FROM session_applied_event e WHERE e.session_id = s.session_id AND e.event_key = '${roadEndEvent.arrival}') THEN 'arrival'
    WHEN EXISTS (SELECT 1 FROM session_applied_event e WHERE e.session_id = s.session_id AND e.event_key = '${roadEndEvent.ended}') THEN 'early'
    ELSE NULL END AS outcome,
  EXISTS (SELECT 1 FROM trace_samples t WHERE t.session_id = s.session_id) AS has_trace
  FROM sessions s LEFT JOIN session_checkpoint c ON c.session_id = s.session_id
  WHERE ${terminalRoad}`;

function toJournal({ has_trace, ...row }: JournalRow): Journal {
  const course = row.venue_id ? getWindingCourse(row.venue_id) : undefined;
  const hasStoredTrace = has_trace === 1;
  return { ...row, courseName: course?.name ?? '와인딩 코스', hasStoredTrace, hasTrace: hasStoredTrace && row.trace_opted_in === 1 };
}

export async function listJournals() {
  const db = await getDatabase();
  const rows = await db.getAllAsync<JournalRow>(select + ' ORDER BY s.started_utc_ms DESC, s.session_id DESC');
  return rows.map(toJournal);
}

export async function getJournal(id: string) {
  const db = await getDatabase();
  const row = await db.getFirstAsync<JournalRow>(select + ' AND s.session_id = ?', id);
  if (!row) return null;
  const journal = toJournal(row);
  if (!row.venue_id) return journal;
  const count = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM sessions s WHERE ${terminalRoad} AND s.venue_id = ?
       AND (s.started_utc_ms < ? OR (s.started_utc_ms = ? AND s.session_id <= ?))`,
    row.venue_id, row.started_utc_ms, row.started_utc_ms, row.session_id,
  );
  return { ...journal, visitOrdinal: count?.n };
}

export async function readSessionNote(id: string) {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ body: string }>(
    `SELECT n.body FROM session_note n JOIN sessions s USING (session_id)
     WHERE ${terminalRoad} AND s.session_id = ?`, id);
  return row?.body ?? null;
}

export async function readJournalTrace(id: string) {
  const db = await getDatabase();
  // Append-only rows are written in drive order. Epoch ids embed a wall-clock offset, so sorting by them
  // would put the second half of a drive first after the clock stepped back.
  return db.getAllAsync<JournalTraceSample>(
    `SELECT t.clock_epoch_id, t.tick_ms, t.lat, t.lon, t.accuracy_m FROM trace_samples t JOIN sessions s USING (session_id)
     WHERE ${terminalRoad} AND s.trace_opted_in = 1 AND s.session_id = ?
     ORDER BY t.rowid`, id);
}

async function canEditJournal(tx: Transaction, id: string) {
  const row = await tx.getFirstAsync<Pick<RoadSession, 'mode' | 'status'>>(
    'SELECT mode, status FROM sessions WHERE session_id = ?', id);
  if (!row) return false;
  if (row.mode !== 'road' || row.status === 'active') throw new Error('종료된 와인딩 일지만 변경할 수 있어요.');
  return true;
}

export function writeSessionNote(id: string, body: string, updatedUtcMs = Date.now()) {
  return writeTransaction(async tx => {
    if (!await canEditJournal(tx, id)) throw new Error('일지를 찾을 수 없어요.');
    if (!body.trim()) {
      await tx.runAsync('DELETE FROM session_note WHERE session_id = ?', id);
      return;
    }
    await tx.runAsync(`INSERT INTO session_note (session_id, body, updated_utc_ms) VALUES (?, ?, ?)
      ON CONFLICT(session_id) DO UPDATE SET body = excluded.body, updated_utc_ms = excluded.updated_utc_ms`,
    id, body, updatedUtcMs);
  });
}

export function deleteJournalTrace(id: string) {
  return writeTransaction(async tx => {
    if (!await canEditJournal(tx, id)) return;
    await tx.runAsync('DELETE FROM trace_samples WHERE session_id = ?', id);
  });
}

export async function deleteJournal(id: string) {
  const deleted = await writeTransaction(async tx => {
    if (!await canEditJournal(tx, id)) return false;
    // The transaction connection may have foreign_keys disabled.
    for (const table of ['session_note', 'trace_samples', 'session_checkpoint', 'codriver_checkpoint', 'session_applied_event']) {
      await tx.runAsync(`DELETE FROM ${table} WHERE session_id = ?`, id);
    }
    const deleted = await tx.runAsync(`DELETE FROM sessions AS s WHERE ${terminalRoad} AND s.session_id = ?`, id);
    if (deleted.changes !== 1) throw new RevisionConflict();
    return true;
  });
  // The driver card's copy of the car lives outside this database; a failure leaves only a car name behind.
  if (deleted) await clearSessionVehicle(id).catch(() => undefined);
}
