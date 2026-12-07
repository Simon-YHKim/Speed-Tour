"""build_app_data: phase-1 winding subset generated from the read-only design kit."""
import hashlib
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import build_app_data  # noqa: E402

KIT = ROOT / "_source" / "RallyRoadbook_v2.1"
DATA = KIT / "data"


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


class BuildWindingData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = build_app_data.build(KIT, generated_at="261207 22:00")
        cls.venues = {v["id"]: v for v in cls.out["venues"]}
        cls.classification = load("classification.json")
        cls.catalog = load("mobile-catalog.json")
        cls.anchors = load("alert-anchors.json")

    def test_only_winding_venues_from_classification(self):
        expected = {v["id"] for v in self.classification["venues"] if v["category"] == "winding"}
        self.assertEqual(set(self.venues), expected)
        self.assertEqual(len(self.venues), 54)

    def test_journal_eligibility_matches_classification_layouts(self):
        journal = [v for v in self.venues.values() if v["journal"]]
        self.assertEqual(len(journal), 50)
        for v in journal:
            self.assertEqual(v["eligibility"], "hud_candidate")

    def test_route_decodes_losslessly_to_source_coords(self):
        courses = {c["id"]: c for c in self.catalog["courses"]}
        for v in self.venues.values():
            source = courses[v["layoutId"]]
            self.assertNotIn("coords", v)
            self.assertEqual(build_app_data.decode_route(v["routeE6Delta"]), source["coords"])
            self.assertEqual(v["km"], source.get("km"))

    def test_encoder_refuses_precision_it_cannot_keep(self):
        with self.assertRaises(ValueError):
            build_app_data.encode_route([[128.4077581, 38.220203]])

    def test_generated_file_stays_under_400kb(self):
        size = len(json.dumps(self.out, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        self.assertLess(size, 400 * 1024)

    def test_entry_and_exit_come_from_source_points(self):
        v = self.venues["SS1"]
        self.assertEqual(v["entry"], {"label": "인제 용대리 미시령계곡캠핑장 앞", "lat": 38.21975, "lon": 128.407737})
        self.assertEqual(v["exit"], {"label": "고성 원암리 델피노", "lat": 38.2120781, "lon": 128.4937301})

    def test_alert_anchor_only_where_source_lists_one(self):
        road = {a["venueId"]: a for a in self.anchors["anchors"] if a["kind"] == "road"}
        with_alert = {vid for vid, v in self.venues.items() if v["alert"] is not None}
        self.assertEqual(with_alert, set(road))
        self.assertEqual(len(with_alert), 50)
        a = self.venues["SS1"]["alert"]
        self.assertEqual((a["lat"], a["lon"], a["radiusM"]), (38.21975, 128.407737, 1000))

    def test_reverse_direction_is_never_assumed(self):
        self.assertTrue(all(v["reverseAllowed"] is False for v in self.venues.values()))

    def test_attribution_is_carried_per_route_and_globally(self):
        for v in self.venues.values():
            self.assertTrue(v["credit"], v["id"])
            self.assertTrue(v["license"], v["id"])
        self.assertEqual(self.out["licenses"], self.catalog["licenses"])

    def test_header_names_sources_with_their_hashes(self):
        header = self.out["_generated"]
        self.assertTrue(header.startswith("생성물."))
        self.assertIn("생성 261207 22:00", header)
        for name in build_app_data.SOURCES:
            digest = hashlib.sha256((DATA / name).read_bytes()).hexdigest()[:12]
            self.assertIn(f"{name} sha256 {digest}", header)

    def test_output_is_sorted_and_deterministic(self):
        ids = [v["id"] for v in self.out["venues"]]
        self.assertEqual(ids, sorted(ids))
        again = build_app_data.build(KIT, generated_at="261207 22:00")
        self.assertEqual(again, self.out)


if __name__ == "__main__":
    unittest.main()
