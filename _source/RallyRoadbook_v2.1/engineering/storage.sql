-- Rally Roadbook, first migration. Runner executes only when user_version = 0.
-- Run PRAGMA foreign_keys = ON, busy_timeout and journal_mode = WAL at connection setup.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

CREATE TABLE preferences (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    near_enabled INTEGER NOT NULL DEFAULT 0 CHECK (near_enabled IN (0, 1)),
    radius_m INTEGER NOT NULL DEFAULT 1000 CHECK (radius_m IN (500, 1000, 3000)),
    trip_venue_id TEXT,
    trace_enabled INTEGER NOT NULL DEFAULT 0 CHECK (trace_enabled IN (0, 1))
) STRICT;
INSERT INTO preferences(singleton) VALUES (1);

CREATE TABLE venue_preference (
    venue_id TEXT PRIMARY KEY,
    muted INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
    favorite_rank INTEGER UNIQUE CHECK (favorite_rank BETWEEN 1 AND 4)
) STRICT;

-- Registered revision/radius change only upon successful OS acknowledgement.
CREATE TABLE region_registry (
    venue_id TEXT PRIMARY KEY,
    desired_revision TEXT,
    desired_radius_m INTEGER CHECK (desired_radius_m IN (500, 1000, 3000)),
    granted_revision TEXT,
    granted_radius_m INTEGER CHECK (granted_radius_m IN (500, 1000, 3000)),
    updated_utc_ms INTEGER NOT NULL,
    CHECK ((desired_revision IS NULL) = (desired_radius_m IS NULL)),
    CHECK ((granted_revision IS NULL) = (granted_radius_m IS NULL))
) STRICT;

CREATE TABLE venue_visit (
    venue_id TEXT PRIMARY KEY,
    visit_seq INTEGER NOT NULL DEFAULT 0 CHECK (visit_seq >= 0),
    occupancy TEXT NOT NULL DEFAULT 'unknown' CHECK (occupancy IN ('unknown','outside','inside','exit_candidate')),
    exited_at_utc_ms INTEGER,
    last_notification_requested_at_utc_ms INTEGER,
    updated_at_utc_ms INTEGER NOT NULL
) STRICT;

CREATE TABLE notification_intent (
    venue_id TEXT NOT NULL REFERENCES venue_visit(venue_id) ON DELETE CASCADE,
    visit_seq INTEGER NOT NULL CHECK (visit_seq > 0),
    notification_id TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL CHECK (state IN ('pending','dispatching','requested','in_app','suppressed','failed')),
    created_utc_ms INTEGER NOT NULL,
    requested_utc_ms INTEGER,
    opened_utc_ms INTEGER,
    PRIMARY KEY (venue_id, visit_seq)
) STRICT;

-- A revision denotes one documented line, layout and direction. New validation uses a new revision.
CREATE TABLE gate_calibration (
    layout_id TEXT NOT NULL,
    layout_version TEXT NOT NULL,
    gate_id TEXT NOT NULL,
    gate_version TEXT NOT NULL,
    direction TEXT NOT NULL CHECK (length(direction) > 0),
    status TEXT NOT NULL CHECK (status IN ('provisional','field_verified')),
    reviewed_utc_ms INTEGER,
    evidence_id TEXT,
    withdrawn_utc_ms INTEGER,
    PRIMARY KEY (layout_id, layout_version, gate_id, gate_version, direction),
    CHECK (status != 'field_verified' OR (reviewed_utc_ms IS NOT NULL AND length(trim(coalesce(evidence_id,''))) > 0))
) STRICT;
CREATE TRIGGER immutable_gate_revision
BEFORE UPDATE OF layout_id, layout_version, gate_id, gate_version, direction, status, reviewed_utc_ms, evidence_id ON gate_calibration
BEGIN SELECT RAISE(ABORT, 'Create a new calibration revision'); END;

CREATE TABLE sessions (
    session_id TEXT PRIMARY KEY,
    mode TEXT NOT NULL CHECK (mode IN ('road','circuit')),
    source TEXT NOT NULL DEFAULT 'device' CHECK (source = 'device'),
    venue_id TEXT,
    layout_id TEXT,
    layout_version TEXT,
    direction TEXT,
    gate_id TEXT,
    gate_version TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','interrupted')),
    started_utc_ms INTEGER NOT NULL,
    ended_utc_ms INTEGER,
    elapsed_ms INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0),
    moving_ms INTEGER NOT NULL DEFAULT 0 CHECK (moving_ms >= 0),
    stopped_ms INTEGER NOT NULL DEFAULT 0 CHECK (stopped_ms >= 0),
    unknown_ms INTEGER NOT NULL DEFAULT 0 CHECK (unknown_ms >= 0),
    distance_m REAL NOT NULL DEFAULT 0 CHECK (distance_m >= 0),
    -- Zero when the length of at least one interruption could not be measured.
    elapsed_complete INTEGER NOT NULL DEFAULT 1 CHECK (elapsed_complete IN (0,1)),
    trace_opted_in INTEGER NOT NULL DEFAULT 0 CHECK (trace_opted_in IN (0,1)),
    revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
    FOREIGN KEY (layout_id, layout_version, gate_id, gate_version, direction)
        REFERENCES gate_calibration(layout_id, layout_version, gate_id, gate_version, direction),
    CHECK (elapsed_ms = moving_ms + stopped_ms + unknown_ms),
    CHECK ((status = 'active') = (ended_utc_ms IS NULL)),
    CHECK ((layout_id IS NULL) = (layout_version IS NULL)),
    CHECK (mode != 'circuit' OR (layout_id IS NOT NULL AND direction IS NOT NULL)),
    CHECK ((gate_id IS NULL) = (gate_version IS NULL)),
    CHECK (gate_id IS NULL OR (mode = 'circuit' AND layout_id IS NOT NULL AND direction IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX one_active_session ON sessions ((1)) WHERE status = 'active';
CREATE TRIGGER revoke_current_trace_consent AFTER UPDATE OF trace_enabled ON preferences
WHEN NEW.trace_enabled = 0 AND OLD.trace_enabled = 1
BEGIN UPDATE sessions SET trace_opted_in = 0 WHERE status = 'active' AND trace_opted_in = 1; END;
CREATE TRIGGER immutable_session_identity
BEFORE UPDATE OF session_id, mode, source, venue_id, layout_id, layout_version, direction, gate_id, gate_version, started_utc_ms ON sessions
BEGIN SELECT RAISE(ABORT, 'Start a new session to change identity'); END;
CREATE TRIGGER terminal_session_stays_closed
BEFORE UPDATE OF status ON sessions
WHEN OLD.status != 'active' AND NEW.status != OLD.status
BEGIN SELECT RAISE(ABORT, 'A terminal session cannot be reopened'); END;

-- Idempotence receipt and compact suspend/recovery state. Neither stores any raw coordinate.
CREATE TABLE session_applied_event (
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    event_key TEXT NOT NULL,
    PRIMARY KEY (session_id, event_key)
) STRICT;
CREATE TABLE session_checkpoint (
    session_id TEXT PRIMARY KEY REFERENCES sessions(session_id) ON DELETE CASCADE,
    clock_epoch_id TEXT NOT NULL,
    last_tick_ms INTEGER NOT NULL CHECK (last_tick_ms >= 0),
    last_fix_utc_ms INTEGER,
    activity_state TEXT NOT NULL CHECK (activity_state IN ('moving','stopped','unknown')),
    lap_ordinal INTEGER CHECK (lap_ordinal >= 1),
    armed_since_tick_ms INTEGER CHECK (armed_since_tick_ms >= 0),
    CHECK (armed_since_tick_ms IS NULL OR armed_since_tick_ms <= last_tick_ms)
) STRICT;

CREATE TABLE laps (
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 1),
    -- One epoch for both boundaries. With an unmeasurable end use an invalid partial and NULL end.
    clock_epoch_id TEXT NOT NULL,
    start_tick_ms INTEGER NOT NULL CHECK (start_tick_ms >= 0),
    end_tick_ms INTEGER,
    duration_ms INTEGER,
    quality TEXT NOT NULL CHECK (quality IN ('valid','estimated','invalid')),
    reason TEXT NOT NULL CHECK (reason IN ('VALID','REFERENCE','INTERRUPTED','INVALID_LAYOUT','IN_LAP','PARTIAL','POOR_FIX','GAP','CLOCK_BREAK')),
    pb_eligible INTEGER NOT NULL CHECK (pb_eligible IN (0,1)),
    PRIMARY KEY (session_id, ordinal),
    CHECK ((duration_ms IS NULL) = (end_tick_ms IS NULL)),
    CHECK (duration_ms IS NULL OR (end_tick_ms > start_tick_ms AND duration_ms = end_tick_ms - start_tick_ms)),
    CHECK (quality = 'invalid' OR duration_ms IS NOT NULL),
    CHECK ((reason = 'VALID') = (quality = 'valid')),
    CHECK ((reason = 'REFERENCE') = (quality = 'estimated')),
    CHECK (pb_eligible = 0 OR quality = 'valid')
) STRICT;
CREATE TRIGGER writable_circuit_gate BEFORE INSERT ON laps
BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM sessions s JOIN gate_calibration g
        ON (g.layout_id,g.layout_version,g.gate_id,g.gate_version,g.direction)
         = (s.layout_id,s.layout_version,s.gate_id,s.gate_version,s.direction)
        WHERE s.session_id = NEW.session_id AND s.mode = 'circuit' AND s.status = 'active'
          AND (NEW.quality != 'valid' OR (g.status = 'field_verified' AND g.withdrawn_utc_ms IS NULL))
    ) THEN RAISE(ABORT, 'Lap requires an active circuit and eligible gate revision') END;
END;
CREATE TRIGGER laps_are_append_only BEFORE UPDATE ON laps
BEGIN SELECT RAISE(ABORT, 'Lap evidence is append-only'); END;
CREATE VIEW personal_bests AS
SELECT s.layout_id, s.layout_version, s.gate_id, s.gate_version, s.direction,
       min(l.duration_ms) AS best_ms
FROM laps l JOIN sessions s ON s.session_id = l.session_id
JOIN gate_calibration g
  ON (g.layout_id,g.layout_version,g.gate_id,g.gate_version,g.direction)
   = (s.layout_id,s.layout_version,s.gate_id,s.gate_version,s.direction)
WHERE l.pb_eligible = 1 AND l.quality = 'valid' AND s.mode = 'circuit' AND s.source = 'device'
  AND g.status = 'field_verified' AND g.withdrawn_utc_ms IS NULL
GROUP BY s.layout_id, s.layout_version, s.gate_id, s.gate_version, s.direction;

-- Optional, local-only device trace. Earlier, explicitly saved sessions may retain their traces.
CREATE TABLE trace_samples (
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    clock_epoch_id TEXT NOT NULL,
    tick_ms INTEGER NOT NULL CHECK (tick_ms >= 0),
    lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lon REAL NOT NULL CHECK (lon BETWEEN -180 AND 180),
    accuracy_m REAL CHECK (accuracy_m >= 0),
    PRIMARY KEY (session_id, clock_epoch_id, tick_ms)
) STRICT;
CREATE TRIGGER consent_for_trace BEFORE INSERT ON trace_samples
WHEN NOT EXISTS (
    SELECT 1 FROM sessions s JOIN preferences p ON p.singleton = 1
    WHERE s.session_id = NEW.session_id AND s.status = 'active'
      AND s.trace_opted_in = 1 AND p.trace_enabled = 1
)
BEGIN SELECT RAISE(ABORT, 'Trace consent required'); END;
CREATE TRIGGER trace_samples_are_append_only BEFORE UPDATE ON trace_samples
BEGIN SELECT RAISE(ABORT, 'Trace evidence is append-only'); END;

PRAGMA user_version = 1;
COMMIT;
