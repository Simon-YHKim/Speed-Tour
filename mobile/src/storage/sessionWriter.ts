import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from './database';

export type Transaction = Pick<SQLiteDatabase, 'getFirstAsync' | 'runAsync'>;
export class RevisionConflict extends Error {}
let tail: Promise<unknown> = Promise.resolve();

export function writeTransaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  const operation = tail.then(async () => {
    const db = await getDatabase();
    for (let attempt = 0; ; attempt++) {
      try {
        let result!: T;
        await db.withExclusiveTransactionAsync(async tx => {
          // Expo runs this on a fresh connection, so the busy timeout set at open does not carry over.
          await tx.getFirstAsync('PRAGMA busy_timeout = 5000');
          result = await work(tx);
        });
        return result;
      } catch (error) {
        const retry = error instanceof RevisionConflict || (error instanceof Error && /SQLITE_BUSY|database is locked/i.test(error.message));
        if (!retry || attempt >= 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
      }
    }
  });
  tail = operation.catch(() => {});
  return operation;
}
