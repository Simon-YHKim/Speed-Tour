import { getWindingCourse } from '@/data/winding';

import { getDatabase, StorageError } from './database';

export type SavedVenue = { venue_id: string; saved_utc_ms: number | null };

const listeners = new Set<() => void>();

export function subscribeSaved(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function listSaved() {
  const db = await getDatabase();
  return db.getAllAsync<SavedVenue>(
    'SELECT venue_id, saved_utc_ms FROM saved_venues ORDER BY saved_utc_ms DESC, venue_id ASC',
  );
}

export async function isSaved(id: string) {
  const db = await getDatabase();
  return (await db.getFirstAsync<{ venue_id: string }>(
    'SELECT venue_id FROM saved_venues WHERE venue_id = ?', [id],
  )) !== null;
}

export async function setSaved(id: string, on: boolean) {
  const tappedAt = Date.now();
  const db = await getDatabase();
  if (on) {
    await db.runAsync(
      'INSERT INTO saved_venues (venue_id, saved_utc_ms) VALUES (?, ?) ' +
      'ON CONFLICT (venue_id) DO UPDATE SET saved_utc_ms = excluded.saved_utc_ms',
      [id, tappedAt],
    );
  } else {
    await db.runAsync('DELETE FROM saved_venues WHERE venue_id = ?', [id]);
  }
  listeners.forEach((listener) => listener());
}

export async function getTripVenue() {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ trip_venue_id: string | null }>(
    'SELECT trip_venue_id FROM preferences WHERE singleton = ?', [1],
  );
  if (!row) throw new StorageError('목적지 설정을 불러올 수 없어요.');
  return row.trip_venue_id;
}

export async function setTripVenue(id: string | null) {
  if (id !== null && !getWindingCourse(id)?.entry) {
    throw new StorageError('진입점이 확인된 코스만 목적지로 지정할 수 있어요.');
  }
  const db = await getDatabase();
  const result = await db.runAsync('UPDATE preferences SET trip_venue_id = ? WHERE singleton = ?', [id, 1]);
  if (!result.changes) throw new StorageError('목적지 설정을 저장할 수 없어요.');
  listeners.forEach((listener) => listener());
}
