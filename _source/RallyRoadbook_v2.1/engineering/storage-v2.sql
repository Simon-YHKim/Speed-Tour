-- Apply once, only if the connection's user_version is 1. Keep v1 schema and records.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE saved_venues (
    venue_id TEXT PRIMARY KEY CHECK (length(trim(venue_id)) > 0),
    saved_utc_ms INTEGER CHECK (saved_utc_ms IS NULL OR saved_utc_ms >= 0)
) STRICT;
-- Earlier versions stored a small list of notification priorities. Original bookmark time is unavailable.
INSERT INTO saved_venues(venue_id,saved_utc_ms)
SELECT venue_id,NULL FROM venue_preference WHERE favorite_rank IS NOT NULL;
CREATE TABLE session_note (
    session_id TEXT PRIMARY KEY REFERENCES sessions(session_id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    updated_utc_ms INTEGER NOT NULL CHECK (updated_utc_ms >= 0)
) STRICT;
CREATE TABLE display_preferences (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    last_category TEXT CHECK (last_category IN ('circuit','winding')),
    reduce_motion INTEGER NOT NULL DEFAULT 0 CHECK (reduce_motion IN (0,1)),
    menu_sounds INTEGER NOT NULL DEFAULT 1 CHECK (menu_sounds IN (0,1)),
    drive_sounds INTEGER NOT NULL DEFAULT 0 CHECK (drive_sounds IN (0,1)),
    haptics_enabled INTEGER NOT NULL DEFAULT 1 CHECK (haptics_enabled IN (0,1)),
    private_notification INTEGER NOT NULL DEFAULT 1 CHECK (private_notification IN (0,1))
) STRICT;
INSERT INTO display_preferences(singleton) VALUES (1);
PRAGMA user_version = 2;
COMMIT;
