import { openDatabaseAsync } from 'expo-sqlite';

import { getTripVenue, isSaved, listSaved, setSaved, setTripVenue, subscribeSaved } from './saved';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const locatedId = 'JP01';
const previewId = 'JP09';
const bookmarks = new Map<string, number | null>();
let trip: string | null;

const db = {
  execAsync: jest.fn().mockResolvedValue(undefined),
  getAllAsync: jest.fn(async (sql: string) => {
    expect(sql).toContain('ORDER BY saved_utc_ms DESC, venue_id ASC');
    return [...bookmarks].sort(([a, first], [b, second]) => (second ?? -1) - (first ?? -1) || a.localeCompare(b))
      .map(([venue_id, saved_utc_ms]) => ({ venue_id, saved_utc_ms }));
  }),
  getFirstAsync: jest.fn(async (sql: string, params?: [string | number]) => {
    if (sql === 'PRAGMA user_version') return { user_version: 3 };
    if (sql.includes('FROM preferences')) {
      expect(params).toEqual([1]);
      return { trip_venue_id: trip };
    }
    expect(sql).toContain('WHERE venue_id = ?');
    const id = params?.[0] as string;
    return bookmarks.has(id) ? { venue_id: id } : null;
  }),
  runAsync: jest.fn(async (sql: string, params: [string, number] | [string] | [string | null, number]) => {
    if (sql.startsWith('INSERT INTO saved_venues')) bookmarks.set(params[0] as string, params[1]!);
    else if (sql.startsWith('DELETE FROM saved_venues')) bookmarks.delete(params[0] as string);
    else if (sql.startsWith('UPDATE preferences')) trip = params[0];
    else throw new Error(`Unexpected write: ${sql}`);
    return { changes: 1 };
  }),
};

beforeEach(() => {
  jest.clearAllMocks();
  bookmarks.clear();
  trip = null;
  jest.mocked(openDatabaseAsync).mockResolvedValue(db as unknown as Awaited<ReturnType<typeof openDatabaseAsync>>);
});

it('sets one located destination independently of saving and clearing bookmarks', async () => {
  await setTripVenue(locatedId);
  expect(await getTripVenue()).toBe(locatedId);
  expect(await isSaved(locatedId)).toBe(false);
  await setSaved(locatedId, true);
  await setSaved(locatedId, false);
  expect(await getTripVenue()).toBe(locatedId);
  await setSaved(locatedId, true);
  await setTripVenue('JP02');
  expect(await getTripVenue()).toBe('JP02');
  await setTripVenue(null);
  expect(await getTripVenue()).toBeNull();
  expect(await isSaved(locatedId)).toBe(true);
});

it('saves a coordinate-less preview and rejects it as a destination without touching the database', async () => {
  await setTripVenue(locatedId);
  await setSaved(previewId, true);
  await expect(setTripVenue(previewId)).rejects.toThrow('진입점');
  await expect(setTripVenue('unknown')).rejects.toThrow('진입점');
  expect(await isSaved(previewId)).toBe(true);
  expect(await getTripVenue()).toBe(locatedId);
  expect(db.runAsync).toHaveBeenCalledTimes(2);
});

it('records tap time through bound parameters and keeps migrated null timestamps last', async () => {
  bookmarks.set('migrated', null);
  const time = jest.spyOn(Date, 'now').mockReturnValueOnce(123).mockReturnValueOnce(456);
  try {
    await setSaved(locatedId, true);
    await setSaved(previewId, true);
    expect(db.runAsync).toHaveBeenNthCalledWith(1, expect.stringContaining('VALUES (?, ?)'), [locatedId, 123]);
    expect(await listSaved()).toEqual([
      { venue_id: previewId, saved_utc_ms: 456 },
      { venue_id: locatedId, saved_utc_ms: 123 },
      { venue_id: 'migrated', saved_utc_ms: null },
    ]);
  } finally {
    time.mockRestore();
  }
});

it('notifies both screens after writes succeed and can unsubscribe', async () => {
  const listener = jest.fn();
  const unsubscribe = subscribeSaved(listener);
  db.runAsync.mockRejectedValueOnce(new Error('disk unavailable'));
  await expect(setSaved(locatedId, true)).rejects.toThrow('disk unavailable');
  expect(listener).not.toHaveBeenCalled();
  await setSaved(locatedId, true);
  await setTripVenue(locatedId);
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  await setTripVenue(null);
  expect(listener).toHaveBeenCalledTimes(2);
});
