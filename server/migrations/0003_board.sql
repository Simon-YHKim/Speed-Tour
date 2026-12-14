-- Course suggestion board. Members post a course under one of the city keys in data/cities.ko.json and
-- report other members' posts; the admin Worker hides or deletes them. Removing a member removes its
-- posts, the reports on them and the reports it made (server/shared.mjs memberRemoval).
CREATE TABLE board_posts (
  id TEXT PRIMARY KEY,                 -- 16 random hex characters
  member_id TEXT NOT NULL,
  city TEXT NOT NULL,                  -- cities[].key
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  points TEXT NOT NULL,                -- JSON [[lat, lng], ...], 2 to 60 points, 5 decimals
  distance_m INTEGER NOT NULL,         -- computed by the relay from the points
  created_at INTEGER NOT NULL,         -- Unix milliseconds
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1))
);
-- A city's page, newest first; id breaks ties so the paging cursor never skips or repeats a post.
CREATE INDEX board_posts_by_city ON board_posts (city, hidden, created_at, id);
-- A member's posts today (the daily limit) and on leaving.
CREATE INDEX board_posts_by_member ON board_posts (member_id, created_at);

CREATE TABLE board_reports (
  post_id TEXT NOT NULL,
  member_id TEXT NOT NULL,             -- member that reported
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'danger', 'privacy', 'other')),
  at INTEGER NOT NULL,
  PRIMARY KEY (post_id, member_id)
);
CREATE INDEX board_reports_by_member ON board_reports (member_id);
