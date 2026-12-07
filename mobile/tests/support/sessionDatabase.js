import { migrations } from '../../src/data/generated/migrations.json';

// Node 24 runs the real kit schema. Only the Expo connection interface is replaced.
export function sessionDatabase() {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(':memory:');
  migrations.forEach(m => db.exec(m.sql));
  const connection = {
    getFirstAsync: async (sql, ...params) => db.prepare(sql).get(...params) ?? null,
    runAsync: async (sql, ...params) => db.prepare(sql).run(...params),
    withExclusiveTransactionAsync: async work => {
      db.exec('BEGIN');
      try { await work(connection); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  return { db, connection };
}
