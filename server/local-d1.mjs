import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** A local SQLite file behind the part of the Cloudflare D1 API that the relay uses. For tests and local runs. */
export function openLocalDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  db.exec(schema);
  const bound = (statement, args) => ({
    first: async () => statement.get(...args) ?? null,
    run: async () => {
      statement.run(...args);
      return { success: true };
    },
  });
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return { bind: (...args) => bound(statement, args), ...bound(statement, []) };
    },
    exec: sql => db.exec(sql),
    close: () => db.close(),
  };
}
