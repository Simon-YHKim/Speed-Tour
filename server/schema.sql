-- Speed Tour ITS relay state. The same file sets up Cloudflare D1
-- (wrangler d1 execute speed-tour-its --remote --file schema.sql) and the local SQLite used by tests.
CREATE TABLE IF NOT EXISTS devices (
  code_hash TEXT PRIMARY KEY,
  device_hash TEXT NOT NULL,
  active INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS only_one_active_device ON devices(active) WHERE active = 1;
CREATE TABLE IF NOT EXISTS quotas (month TEXT PRIMARY KEY, calls INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS traffic_cache (course_id TEXT PRIMARY KEY, readings TEXT NOT NULL, expires INTEGER NOT NULL);
