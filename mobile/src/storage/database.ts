import type { SQLiteDatabase } from 'expo-sqlite';

import { migrations } from '@/data/generated/migrations.json';

type MigrationConnection = Pick<SQLiteDatabase, 'execAsync' | 'getFirstAsync' | 'isInTransactionAsync'>;
const latestVersion = migrations[migrations.length - 1].version;

export class StorageError extends Error {}

export function pendingMigrations(currentVersion: number) {
  return migrations.filter(({ version }) => version > currentVersion);
}

async function readVersion(db: MigrationConnection) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (!row || row.user_version < 0) throw new StorageError('저장소 버전을 확인할 수 없어요.');
  if (row.user_version > latestVersion) {
    throw new StorageError('더 최신 앱에서 만든 저장소예요. 저장하려면 앱을 업데이트해 주세요.');
  }
  return row.user_version;
}

export async function configureAndMigrate(db: MigrationConnection) {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  let currentVersion = await readVersion(db);
  await db.execAsync('PRAGMA journal_mode = WAL;');
  for (const migration of pendingMigrations(currentVersion)) {
    if (migration.version <= currentVersion) continue;
    try {
      // Each kit script owns its transaction and commits its user_version with the schema.
      await db.execAsync(migration.sql);
    } catch (cause) {
      if (await db.isInTransactionAsync()) await db.execAsync('ROLLBACK;');
      // Another connection may have committed this version while BEGIN IMMEDIATE waited.
      currentVersion = await readVersion(db);
      if (currentVersion < migration.version) {
        throw new StorageError(`저장소 v${migration.version} 업데이트에 실패했어요.`, { cause });
      }
    }
  }
}

async function openDatabase() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- A missing native module must reject this open, not crash route loading.
  const { openDatabaseAsync } = require('expo-sqlite') as typeof import('expo-sqlite');
  const db = await openDatabaseAsync('roadbook.db');
  try {
    await configureAndMigrate(db);
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

let opening: Promise<SQLiteDatabase> | undefined;

/** Concurrent callers share one fully migrated connection. A failed open can be retried. */
export function getDatabase() {
  opening ??= openDatabase().catch((error) => {
    opening = undefined;
    throw error;
  });
  return opening;
}
