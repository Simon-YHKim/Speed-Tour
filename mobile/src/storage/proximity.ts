import type { SQLiteDatabase } from 'expo-sqlite';
import { getWindingCourse } from '@/data/winding';
import { currentAnchor, type Radius, type Region } from '@/domain/proximity/regions';
import { nearbyId } from '@/domain/proximity/response';
import { newVisit, transition, type Visit, type Delivery, type Observation } from '@/domain/proximity/visit';
import { getDatabase } from './database';

export type DisplayKey = 'menu_sounds' | 'drive_sounds' | 'haptics_enabled' | 'reduce_motion' | 'private_notification';
export type Preferences = Record<DisplayKey, number> & { near_enabled: number; radius_m: Radius; trace_enabled: number };
export async function readPreferences() {
  const db = await getDatabase();
  const p = await db.getFirstAsync<Preferences>(
    'SELECT p.*, d.* FROM preferences p JOIN display_preferences d USING(singleton) WHERE p.singleton=1');
  if (!p) throw new Error('설정을 읽을 수 없어요.');
  return p;
}

export async function writeNearby(enabled: boolean, radius: Radius) {
  await (await getDatabase()).runAsync('UPDATE preferences SET near_enabled=?, radius_m=? WHERE singleton=1', +enabled, radius);
}
export async function writeDisplay(key: DisplayKey, enabled: boolean) {
  const columns: Record<DisplayKey, string> = { menu_sounds: 'menu_sounds', drive_sounds: 'drive_sounds',
    haptics_enabled: 'haptics_enabled', reduce_motion: 'reduce_motion', private_notification: 'private_notification' };
  await (await getDatabase()).runAsync(`UPDATE display_preferences SET ${columns[key]}=? WHERE singleton=1`, +enabled);
}
export async function hasActiveSession(db?: SQLiteDatabase) {
  return !!await (db ?? await getDatabase()).getFirstAsync("SELECT 1 FROM sessions WHERE status = 'active' LIMIT 1");
}

export async function readVisit(id: string) {
  return (await getDatabase()).getFirstAsync<Visit & { updated_at_utc_ms: number }>(
    'SELECT * FROM venue_visit WHERE venue_id=?', id);
}
export async function muteVisit(id: string, seq: number) {
  // The kit has no per-visit mute column. Suppress this receipt only. Occupancy still requires a new exit/entry.
  await (await getDatabase()).runAsync(`UPDATE notification_intent SET state='suppressed'
    WHERE venue_id=? AND visit_seq=? AND EXISTS
    (SELECT 1 FROM venue_visit WHERE venue_id=? AND visit_seq=? AND occupancy IN ('inside','exit_candidate'))`,
  id, seq, id, seq);
}

export async function isVenueMuted(id: string) {
  const row = await (await getDatabase()).getFirstAsync<{ muted: number }>(
    'SELECT muted FROM venue_preference WHERE venue_id=?', id);
  return row?.muted === 1;
}

export async function setVenueMuted(id: string, muted: boolean) {
  await (await getDatabase()).runAsync(`INSERT INTO venue_preference(venue_id, muted) VALUES(?,?)
    ON CONFLICT(venue_id) DO UPDATE SET muted=excluded.muted`, id, +muted);
}

export async function venuePreferences() {
  const rows = await (await getDatabase()).getAllAsync<{ venue_id: string; muted: number; favorite_rank: number | null }>(
    'SELECT venue_id, muted, favorite_rank FROM venue_preference WHERE muted=1 OR favorite_rank IS NOT NULL ORDER BY favorite_rank, venue_id');
  return {
    muted: new Set(rows.filter(r => r.muted).map(r => r.venue_id)),
    ranked: rows.filter(r => r.favorite_rank !== null).map(r => r.venue_id),
  };
}

type Registry = { venue_id: string; granted_revision: string | null; granted_radius_m: Radius | null;
  desired_revision: string | null; desired_radius_m: Radius | null; updated_utc_ms: number };
export async function registry() {
  return (await getDatabase()).getAllAsync<Registry>('SELECT * FROM region_registry');
}

// Expo opens a separate connection for exclusive transactions. Take the writer lock before reading
// a snapshot so concurrent session commits cannot cause a deferred read-to-write upgrade failure.
async function transaction<T>(body: (tx: SQLiteDatabase) => Promise<T>) {
  const db = await getDatabase();
  let value!: T;
  await db.withExclusiveTransactionAsync(async tx => {
    await tx.execAsync('PRAGMA busy_timeout=5000; UPDATE region_registry SET updated_utc_ms=updated_utc_ms WHERE 0');
    value = await body(tx);
  });
  return value;
}
export async function saveDesired(regions: Region[]) {
  await transaction(async tx => {
    await tx.runAsync('UPDATE region_registry SET desired_revision=NULL, desired_radius_m=NULL');
    for (const r of regions) {
      await tx.runAsync(`INSERT INTO region_registry(venue_id,desired_revision,desired_radius_m,updated_utc_ms)
        VALUES(?,?,?,?) ON CONFLICT(venue_id) DO UPDATE SET desired_revision=excluded.desired_revision,
        desired_radius_m=excluded.desired_radius_m`, r.id, r.revision, r.radius, Date.now());
    }
  });
}

export async function saveGranted(regions: Region[], baselines: Map<string, Visit['occupancy']>) {
  await transaction(async tx => {
    await tx.runAsync('UPDATE region_registry SET granted_revision=NULL, granted_radius_m=NULL');
    const now = Date.now();
    for (const r of regions) {
      await tx.runAsync('UPDATE region_registry SET granted_revision=?, granted_radius_m=?,updated_utc_ms=? WHERE venue_id=?',
        r.revision, r.radius, now, r.id);
    }
    for (const [id, state] of baselines) {
      await tx.runAsync(`INSERT INTO venue_visit(venue_id,occupancy,updated_at_utc_ms) VALUES(?,?,?)
        ON CONFLICT(venue_id) DO UPDATE SET occupancy=excluded.occupancy,exited_at_utc_ms=NULL,
        updated_at_utc_ms=excluded.updated_at_utc_ms`, id, state, now);
    }
    await tx.runAsync('DELETE FROM region_registry WHERE granted_revision IS NULL AND desired_revision IS NULL');
  });
}

export type Receipt = { id: string; seq: number; identifier: string; privateContent: boolean; delivery: 'dispatching' | 'in_app' };
export async function observeRegion(region: Pick<Region,'id'|'revision'|'radius'>, event: Observation,
  delivery: Delivery, native: boolean): Promise<Receipt | null> {
  const now = Date.now();
  const course = getWindingCourse(region.id);
  if (!course || !currentAnchor(course.alert, now)) return null;
  return transaction(async tx => {
    const gate = await tx.getFirstAsync<{ muted: number; private_notification: number; registered: number; granted_revision: string | null }>(`
      SELECT coalesce(v.muted,0) muted, d.private_notification, r.updated_utc_ms registered, r.granted_revision FROM region_registry r
      JOIN preferences p ON p.singleton=1 JOIN display_preferences d USING(singleton)
      LEFT JOIN venue_preference v ON v.venue_id=r.venue_id
      WHERE r.venue_id=? AND p.near_enabled=1 AND p.radius_m=? AND r.desired_revision=? AND r.desired_radius_m=p.radius_m
      AND (?=0 OR (r.granted_revision=r.desired_revision AND r.granted_radius_m=p.radius_m))`,
    region.id, region.radius, region.revision, +native);
    if (!gate) return null;
    const row = await tx.getFirstAsync<Visit & { updated_at_utc_ms: number }>('SELECT * FROM venue_visit WHERE venue_id=?', region.id);
    // saveGranted timestamps the registration and its baseline together. Neither platform tags its
    // initial callback. Consume that first report even if it disagrees with the pre-registration fix.
    const awaitingInitial = gate.granted_revision !== null && row?.updated_at_utc_ms === gate.registered;
    if (awaitingInitial && !native) return null;
    const previous = row ?? newVisit;
    const baseline = awaitingInitial ? { ...previous, occupancy: 'unknown' as const } : previous;
    const next = transition(baseline, event, now, gate.muted || await hasActiveSession(tx) ? 'suppressed' : delivery);
    if (next.visit === previous) return null;
    const v = next.visit;
    await tx.runAsync(`INSERT INTO venue_visit
      (venue_id,visit_seq,occupancy,exited_at_utc_ms,last_notification_requested_at_utc_ms,updated_at_utc_ms)
      VALUES (?,?,?,?,?,?) ON CONFLICT(venue_id) DO UPDATE SET visit_seq=excluded.visit_seq,occupancy=excluded.occupancy,
      exited_at_utc_ms=excluded.exited_at_utc_ms,last_notification_requested_at_utc_ms=excluded.last_notification_requested_at_utc_ms,
      updated_at_utc_ms=excluded.updated_at_utc_ms`,
    region.id,v.visit_seq,v.occupancy,v.exited_at_utc_ms,v.last_notification_requested_at_utc_ms,Math.max(now, gate.registered + 1));
    if (!next.intent) return null;
    const identifier = nearbyId(region.id,v.visit_seq);
    await tx.runAsync(`INSERT INTO notification_intent(venue_id,visit_seq,notification_id,state,created_utc_ms)
      VALUES(?,?,?,?,?)`, region.id,v.visit_seq,identifier,next.intent,now);
    return next.intent === 'suppressed' ? null : { id: region.id, seq: v.visit_seq, identifier,
      privateContent: !!gate.private_notification, delivery: next.intent };
  });
}
export async function finishRequest(identifier: string, accepted: boolean) {
  await (await getDatabase()).runAsync(`UPDATE notification_intent SET state=?, requested_utc_ms=?
    WHERE notification_id=? AND state='dispatching'`, accepted ? 'requested' : 'failed', accepted ? Date.now() : null, identifier);
}
export async function suppressPendingRequests() {
  await (await getDatabase()).runAsync("UPDATE notification_intent SET state='suppressed' WHERE notification_id LIKE 'near/%' AND state IN ('pending','dispatching')");
}
export async function claimOpen(identifier: string) {
  return transaction(async tx => {
    const changed = await tx.runAsync(`UPDATE notification_intent SET opened_utc_ms=?
      WHERE notification_id=? AND opened_utc_ms IS NULL`, Date.now(),identifier);
    if (changed.changes) return 'opened' as const;
    return await tx.getFirstAsync('SELECT 1 FROM notification_intent WHERE notification_id=?', identifier)
      ? 'duplicate' as const : 'missing' as const;
  });
}
