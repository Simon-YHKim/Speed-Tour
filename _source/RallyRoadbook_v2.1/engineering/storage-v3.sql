-- user_version 2 -> 3. Run only inside the single migration runner after checking user_version.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE codriver_preferences (
  kind TEXT PRIMARY KEY CHECK (kind IN ('road','circuit')),
  output TEXT NOT NULL DEFAULT 'visual' CHECK (output IN ('off','visual','voice_visual')),
  lead TEXT NOT NULL DEFAULT 'normal' CHECK (lead IN ('late','normal','early'))
) STRICT;
INSERT INTO codriver_preferences(kind) VALUES ('road'),('circuit');
CREATE TABLE codriver_checkpoint (
  session_id TEXT PRIMARY KEY REFERENCES sessions(session_id) ON DELETE CASCADE,
  pack_revision TEXT NOT NULL CHECK(length(pack_revision)>0),
  layout_id TEXT NOT NULL CHECK(length(layout_id)>0),
  direction TEXT NOT NULL CHECK(length(direction)>0),
  pass_ordinal INTEGER NOT NULL CHECK(pass_ordinal >= 1),
  -- Progress is nullable. A restart or uncertain match needs fresh samples before arming.
  progress_m REAL CHECK(progress_m IS NULL OR progress_m>=0),
  needs_reacquire INTEGER NOT NULL DEFAULT 1 CHECK(needs_reacquire IN (0,1))
) STRICT;
CREATE TRIGGER codriver_valid_session
BEFORE INSERT ON codriver_checkpoint
WHEN NOT EXISTS (
 SELECT 1 FROM sessions s WHERE s.session_id=NEW.session_id AND s.source='device' AND s.status='active'
 AND s.layout_id=NEW.layout_id AND s.direction=NEW.direction
)
BEGIN SELECT RAISE(ABORT,'Active device session, layout and direction required'); END;
CREATE TRIGGER codriver_progress_update
BEFORE UPDATE ON codriver_checkpoint
WHEN NEW.session_id<>OLD.session_id OR NEW.pack_revision<>OLD.pack_revision OR NEW.layout_id<>OLD.layout_id
 OR NEW.direction<>OLD.direction OR NEW.pass_ordinal<OLD.pass_ordinal OR NEW.pass_ordinal>OLD.pass_ordinal+1
 OR NOT EXISTS (SELECT 1 FROM sessions s WHERE s.session_id=OLD.session_id AND s.status='active')
BEGIN SELECT RAISE(ABORT,'Invalid note pack or pass transition'); END;
PRAGMA user_version=3;
COMMIT;
