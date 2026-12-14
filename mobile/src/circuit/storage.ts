import { trackFor } from '@/archive/catalog';
import { dataVersion } from '@/data/generated/winding.json';
import { getDatabase } from '@/storage/database';
import { writeTransaction } from '@/storage/sessionWriter';
import type { RoadSession } from '@/storage/sessions';
import { canTime, type Track } from './run';
import { inje, type Lap } from './timing';

type StoredLap = { session_id: string; ordinal: number; reason: string; duration_ms: number | null; start_tick_ms: number };
type Session = RoadSession & { gate_id: string | null; gate_version: string | null };
export type CircuitRecord = Session & { laps: StoredLap[] };
export type Snapshot = { id: string; elapsed: number; start: number | null; laps: readonly Lap[]; finished?: boolean };

export function beginCircuit(id: string, track: Track, timed: boolean, started: number) {
  return writeTransaction(async tx => {
    const known = trackFor(track.venueId, track.id);
    if (!known || (timed && !canTime(known))) throw new Error('지원하지 않는 레이아웃이에요.');
    if (timed) {
      await tx.runAsync(`INSERT INTO gate_calibration(layout_id,layout_version,gate_id,gate_version,direction,status)
        VALUES (?,?,?,?,'forward','provisional') ON CONFLICT DO NOTHING`, known.id, dataVersion, inje.gateId, inje.gateVersion);
      if (!await tx.getFirstAsync(`SELECT 1 FROM gate_calibration WHERE layout_id=? AND layout_version=? AND
        gate_id=? AND gate_version=? AND direction='forward' AND withdrawn_utc_ms IS NULL AND status='provisional'`,
      known.id, dataVersion, inje.gateId, inje.gateVersion)) throw new Error('사용이 중단된 계측선이에요.');
    }
    await tx.runAsync(`INSERT INTO sessions(session_id,mode,venue_id,layout_id,layout_version,direction,
      gate_id,gate_version,started_utc_ms) VALUES (?,'circuit',?,?,?,'forward',?,?,?)`,
    id, known.venueId, known.id, dataVersion, timed ? inje.gateId : null, timed ? inje.gateVersion : null, started);
  });
}

export function saveCircuit({ id, elapsed, start, laps, finished = false }: Snapshot) {
  return writeTransaction(async tx => {
    const row = await tx.getFirstAsync<Session>("SELECT * FROM sessions WHERE session_id=? AND mode='circuit'", id);
    if (!row || row.status !== 'active' || elapsed < row.elapsed_ms) throw new Error('기록 상태가 바뀌었어요.');
    const receipt = [id, row.gate_version, elapsed, start, laps.length, finished].join('/');
    const event = await tx.runAsync('INSERT OR IGNORE INTO session_applied_event(session_id,event_key) VALUES (?,?)', id, receipt);
    if (!event.changes) return;
    const epoch = 'circuit/' + id;
    const stored = await tx.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM laps WHERE session_id=?', id);
    for (const lap of laps.slice(stored?.n ?? 0)) {
      if (lap.end > elapsed) throw new Error('잘못된 경계 시각이에요.');
      await tx.runAsync(`INSERT INTO laps(session_id,ordinal,clock_epoch_id,start_tick_ms,end_tick_ms,
        duration_ms,quality,reason,pb_eligible) VALUES (?,?,?,?,?,?,?,?,0)`, id, lap.lapIndex, epoch, lap.start,
      lap.end, lap.end - lap.start, lap.reason === 'REFERENCE' ? 'estimated' : 'invalid', lap.reason);
    }
    await tx.runAsync(`INSERT OR REPLACE INTO session_checkpoint(session_id,clock_epoch_id,last_tick_ms,activity_state,
      lap_ordinal,armed_since_tick_ms) VALUES (?,?,?,'unknown',?,?)`, id, epoch, elapsed, start === null ? null : laps.length + 1, start);
    await tx.runAsync(`UPDATE sessions SET elapsed_ms=?,unknown_ms=?,revision=revision+1,status=?,ended_utc_ms=?
      WHERE session_id=?`, elapsed, elapsed, finished ? 'completed' : 'active', finished ? row.started_utc_ms + elapsed : null, id);
  });
}

// The old monotonic epoch cannot be proved after process death. Never extrapolate its end.
export function sealInterrupted(id: string, revision: number) {
  return writeTransaction(async tx => {
    const active = await tx.getFirstAsync(`SELECT 1 FROM sessions WHERE session_id=? AND mode='circuit'
      AND status='active' AND revision=?`, id, revision);
    if (!active) throw new Error('기록 상태가 바뀌었어요.');
    await tx.runAsync(`INSERT INTO laps(session_id,ordinal,clock_epoch_id,start_tick_ms,quality,reason,pb_eligible)
      SELECT session_id,lap_ordinal,clock_epoch_id,armed_since_tick_ms,'invalid','INTERRUPTED',0
      FROM session_checkpoint WHERE session_id=? AND lap_ordinal IS NOT NULL`, id);
    await tx.runAsync(`UPDATE sessions SET status='interrupted',elapsed_complete=0,ended_utc_ms=started_utc_ms+elapsed_ms,
      revision=revision+1 WHERE session_id=?`, id);
  });
}

export async function circuitHistory(): Promise<CircuitRecord[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<Session & StoredLap>(`SELECT s.*, l.ordinal, l.reason, l.duration_ms, l.start_tick_ms
    FROM sessions s LEFT JOIN laps l ON s.session_id = l.session_id
    WHERE s.mode='circuit' ORDER BY s.started_utc_ms DESC, s.session_id, l.ordinal`);
  const results = new Map<string, CircuitRecord>();
  for (const row of rows) {
    const { ordinal, reason, duration_ms, start_tick_ms, ...session } = row;
    const group: CircuitRecord = results.get(row.session_id) ?? { ...session, laps: [] };
    if (ordinal != null) group.laps.push({ session_id: row.session_id, ordinal, reason, duration_ms, start_tick_ms });
    results.set(row.session_id, group);
  }
  return [...results.values()];
}
