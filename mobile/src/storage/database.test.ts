import { migrations } from '@/data/generated/migrations.json';
import { configureAndMigrate, getDatabase, pendingMigrations } from './database';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const setup = 'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;';
const wal = 'PRAGMA journal_mode = WAL;';

function connection(version: number) {
  return {
    execAsync: jest.fn().mockResolvedValue(undefined),
    getFirstAsync: jest.fn().mockResolvedValue({ user_version: version }),
    isInTransactionAsync: jest.fn().mockResolvedValue(true),
    closeAsync: jest.fn().mockResolvedValue(undefined),
  };
}

it.each([
  [0, [1, 2, 3]], [1, [2, 3]], [2, [3]], [3, []],
] as const)('selects and runs only pending scripts from v%i', async (version, expected) => {
  const db = connection(version);
  expect(pendingMigrations(version).map((m) => m.version)).toEqual(expected);
  await configureAndMigrate(db);
  expect(db.getFirstAsync).toHaveBeenCalledWith('PRAGMA user_version');
  expect(db.execAsync.mock.calls.flat()).toEqual([setup, wal, ...expected.map((v) => migrations[v - 1].sql)]);
});

it.each([true, false])('stops at a failed v2 and rolls back only an open transaction (%s)', async (open) => {
  const db = connection(1);
  db.isInTransactionAsync.mockResolvedValue(open);
  db.execAsync.mockImplementation(async (sql) => {
    if (sql === migrations[1].sql) throw new Error('busy or interrupted');
  });
  await expect(configureAndMigrate(db)).rejects.toThrow('v2');
  expect(db.execAsync.mock.calls.flat()).toEqual([setup, wal, migrations[1].sql, ...(open ? ['ROLLBACK;'] : [])]);
});

it('recognizes versions already committed by another connection', async () => {
  const db = connection(3);
  db.getFirstAsync.mockResolvedValueOnce({ user_version: 1 });
  db.execAsync.mockImplementation(async (sql) => {
    if (sql === migrations[1].sql) throw new Error('table already exists');
  });
  await configureAndMigrate(db);
  expect(db.execAsync.mock.calls.flat()).toEqual([setup, wal, migrations[1].sql, 'ROLLBACK;']);
});

it('protects a newer database before changing journal mode or schema', async () => {
  const db = connection(4);
  await expect(configureAndMigrate(db)).rejects.toThrow('최신 앱');
  expect(db.execAsync.mock.calls.flat()).toEqual([setup]);
});

it('closes a failed connection, then shares a single retry across callers', async () => {
  const { openDatabaseAsync } = jest.requireMock('expo-sqlite');
  const failed = connection(2);
  failed.execAsync.mockRejectedValueOnce(new Error('open failed'));
  const ready = connection(3);
  openDatabaseAsync.mockResolvedValueOnce(failed).mockResolvedValueOnce(ready);
  await expect(getDatabase()).rejects.toThrow('open failed');
  expect(failed.closeAsync).toHaveBeenCalledTimes(1);
  const opening = getDatabase();
  expect(getDatabase()).toBe(opening);
  await expect(opening).resolves.toBe(ready);
  expect(openDatabaseAsync).toHaveBeenCalledTimes(2);
  expect(ready.closeAsync).not.toHaveBeenCalled();
});
