-- Members join with an invite code from the admin page; one device token per member.
-- The relay Worker (server/worker.mjs) and the admin Worker (admin/worker.mjs) share these tables.
DROP INDEX IF EXISTS only_one_active_device;
DROP TABLE IF EXISTS devices;

CREATE TABLE members (
  id TEXT PRIMARY KEY,                 -- 16 random hex characters
  nickname TEXT NOT NULL,
  device_hash TEXT UNIQUE,             -- SHA-256 of the app's 64-hex device token
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  monthly_limit INTEGER CHECK (monthly_limit IS NULL OR monthly_limit BETWEEN 0 AND 1000),
  created_at INTEGER NOT NULL,         -- Unix milliseconds
  last_seen_at INTEGER
);

-- A code with member_id set replaces that member's device; without it, it creates a member.
CREATE TABLE invites (
  code_hash TEXT PRIMARY KEY,          -- SHA-256 of the normalized 16-character code
  member_id TEXT,
  memo TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  used_by TEXT,                        -- member that used it
  used_device TEXT,                    -- device hash that used it; lets a lost response be retried
  revoked_at INTEGER
);

CREATE TABLE member_usage (
  member_id TEXT NOT NULL,
  month TEXT NOT NULL,                 -- KST YYYY-MM
  calls INTEGER NOT NULL,              -- ITS calls this member caused; cached answers are not counted
  PRIMARY KEY (member_id, month)
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT OR IGNORE INTO settings (key, value) VALUES ('its_monthly_limit', 100), ('member_monthly_limit', 30);

CREATE TABLE admin_sessions (token_hash TEXT PRIMARY KEY, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
-- Sign-in attempts per 10-minute window and connecting address. The address is kept only inside a
-- hash keyed with the admin key, and rows go once their window has passed.
CREATE TABLE admin_login_failures (bucket TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL);
-- The log names no one: it points at a member or a code, and the admin page shows their current
-- nickname or memo. Once a member is deleted the pointer leads nowhere.
CREATE TABLE admin_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  action TEXT NOT NULL,
  member_id TEXT,
  code_hash TEXT,
  detail TEXT NOT NULL DEFAULT ''      -- limits or changed field names, never a nickname
);
