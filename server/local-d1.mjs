import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const migrationsDir = new URL('./migrations/', import.meta.url);
const returnsRows = sql => /^\s*(SELECT|WITH)\b|\bRETURNING\b/i.test(sql);

/**
 * A local SQLite file behind the part of the Cloudflare D1 API that the Workers use
 * (prepare → bind → first/all/run, and batch as one transaction). For tests and local runs.
 * Applies server/migrations in order and remembers which ones it applied.
 */
export function openLocalDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  db.exec('CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');
  const applied = new Set(db.prepare('SELECT name FROM local_migrations').all().map(row => row.name));
  for (const name of readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort()) {
    if (applied.has(name)) continue;
    db.exec('BEGIN');
    try {
      db.exec(readFileSync(new URL(name, migrationsDir), 'utf8'));
      db.prepare('INSERT INTO local_migrations (name) VALUES (?)').run(name);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const execute = (sql, args) => {
    const statement = db.prepare(sql);
    if (returnsRows(sql)) {
      const results = statement.all(...args);
      return { results, success: true, meta: { changes: results.length } };
    }
    const { changes, lastInsertRowid } = statement.run(...args);
    return { results: [], success: true, meta: { changes: Number(changes), last_row_id: Number(lastInsertRowid) } };
  };
  const statement = (sql, args) => ({
    sql, args,
    bind: (...values) => statement(sql, values),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => execute(sql, args),
    run: async () => execute(sql, args),
  });
  return {
    prepare: sql => statement(sql, []),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(item => execute(item.sql, item.args));
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    exec: sql => db.exec(sql),
    close: () => db.close(),
  };
}
