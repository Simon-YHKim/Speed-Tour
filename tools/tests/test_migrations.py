import hashlib
import json
import sqlite3
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import build_app_data


class BundledMigrations(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bundle = json.loads((build_app_data.OUT / "migrations.json").read_bytes())
        cls.scripts = cls.bundle["migrations"]

    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)

    def version(self):
        return self.db.execute("PRAGMA user_version").fetchone()[0]

    def apply_pending(self):
        versions = []
        for script in self.scripts:
            if script["version"] > self.version():
                self.db.executescript(script["sql"])
                versions.append(self.version())
        return versions

    def test_bundle_matches_generator_and_original_bytes(self):
        header = self.bundle["_generated"]
        self.assertRegex(header, r" · 생성 \d{6} \d{2}:\d{2}$")
        timestamp = header.rsplit(" · 생성 ", 1)[1]
        self.assertEqual(self.bundle, build_app_data.build_migrations(build_app_data.KIT, timestamp))
        self.assertEqual([(s["version"], s["file"]) for s in self.scripts],
                         [(1, "storage.sql"), (2, "storage-v2.sql"), (3, "storage-v3.sql")])
        for script in self.scripts:
            name = script["file"]
            raw = (build_app_data.KIT / "engineering" / name).read_bytes()
            digest = hashlib.sha256(raw).hexdigest()
            self.assertEqual(script["sql"].encode("utf-8"), raw)
            self.assertEqual(script["sha256"], digest)
            self.assertIn(f"{name} sha256 {digest[:12]}", header)

    def test_empty_database_reaches_each_version_and_has_the_kit_schema(self):
        self.assertEqual(self.version(), 0)
        self.assertEqual(self.apply_pending(), [1, 2, 3])
        self.assertEqual(self.apply_pending(), [])
        expected = {
            "table": {"preferences", "venue_preference", "region_registry", "venue_visit",
                      "notification_intent", "gate_calibration", "sessions", "session_applied_event",
                      "session_checkpoint", "laps", "trace_samples", "saved_venues", "session_note",
                      "display_preferences", "codriver_preferences", "codriver_checkpoint"},
            "trigger": {"immutable_gate_revision", "revoke_current_trace_consent",
                        "immutable_session_identity", "terminal_session_stays_closed",
                        "writable_circuit_gate", "laps_are_append_only", "consent_for_trace",
                        "trace_samples_are_append_only", "codriver_valid_session", "codriver_progress_update"},
            "view": {"personal_bests"},
            "index": {"one_active_session"},
        }
        objects = set(self.db.execute("SELECT type, name FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'"))
        self.assertEqual(objects, {(kind, name) for kind, names in expected.items() for name in names})

    def test_resume_retains_v1_favorite_and_only_applies_missing_versions(self):
        self.db.executescript(self.scripts[0]["sql"])
        self.db.execute("INSERT INTO venue_preference(venue_id, favorite_rank) VALUES ('SS1', 1)")
        self.db.commit()
        self.assertEqual(self.apply_pending(), [2, 3])
        self.assertEqual(self.db.execute("SELECT * FROM saved_venues").fetchall(), [("SS1", None)])

    def test_failed_v2_transaction_can_be_rolled_back_and_retried(self):
        self.db.executescript(self.scripts[0]["sql"])
        self.db.execute("CREATE TABLE session_note(id)")
        with self.assertRaisesRegex(sqlite3.OperationalError, "session_note already exists"):
            self.db.executescript(self.scripts[1]["sql"])
        self.assertTrue(self.db.in_transaction)
        self.db.rollback()
        self.assertEqual(self.version(), 1)
        self.assertIsNone(self.db.execute("SELECT name FROM sqlite_schema WHERE name='saved_venues'").fetchone())
        self.db.execute("DROP TABLE session_note")
        self.assertEqual(self.apply_pending(), [2, 3])
