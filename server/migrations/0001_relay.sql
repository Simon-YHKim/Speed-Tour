-- Speed Tour ITS relay, first schema (single paired device). Applied to the remote D1 on 2026-12-15
-- before migrations were tracked, so every statement must stay idempotent. 0002 replaces devices.
CREATE TABLE IF NOT EXISTS devices (
  code_hash TEXT PRIMARY KEY,
  device_hash TEXT NOT NULL,
  active INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS only_one_active_device ON devices(active) WHERE active = 1;
CREATE TABLE IF NOT EXISTS quotas (month TEXT PRIMARY KEY, calls INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS traffic_cache (course_id TEXT PRIMARY KEY, readings TEXT NOT NULL, expires INTEGER NOT NULL);
