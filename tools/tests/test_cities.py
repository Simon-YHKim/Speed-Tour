"""build_cities: board units get a point from the OSM place labels."""
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import build_app_data  # noqa: E402


class BuildCitiesTest(unittest.TestCase):
    def make(self, folder, units, labels):
        cities = Path(folder) / "cities.json"
        cities.write_text(json.dumps({"cities": units}, ensure_ascii=False), encoding="utf-8")
        osm = Path(folder) / "osm.db"
        db = sqlite3.connect(osm)
        db.execute("CREATE TABLE features (id INTEGER PRIMARY KEY, kind TEXT, rank REAL, name TEXT, path TEXT)")
        db.executemany("INSERT INTO features (kind, rank, name, path) VALUES ('place', ?, ?, ?)", labels)
        db.commit()
        db.close()
        return cities, osm

    def test_takes_the_label_point_and_splits_the_two_goseong(self):
        with tempfile.TemporaryDirectory() as folder:
            cities, osm = self.make(folder, [
                {"key": "강원 고성군", "sido": "강원", "name": "고성군"},
                {"key": "경남 고성군", "sido": "경남", "name": "고성군"},
                {"key": "광주광역시", "sido": "광주", "name": "광주광역시", "osm": "광주"},
            ], [(9, "고성군", "1283222 349733"), (9, "고성군", "1284678 383808"), (9, "광주", "1269165 351595"),
                (3, "광주", "1000000 300000")])
            rows = build_app_data.build_cities(cities, osm, "t")["cities"]
            self.assertEqual([(r["key"], r["lat"], r["lon"]) for r in rows], [
                ("강원 고성군", 38.3808, 128.4678), ("경남 고성군", 34.9733, 128.3222), ("광주광역시", 35.1595, 126.9165)])

    def test_stops_when_a_unit_has_no_label(self):
        with tempfile.TemporaryDirectory() as folder:
            cities, osm = self.make(folder, [{"key": "없는군", "sido": "강원", "name": "없는군"}], [])
            with self.assertRaises(SystemExit):
                build_app_data.build_cities(cities, osm, "t")

    def test_the_bundled_list_covers_every_unit_once(self):
        data = json.loads((ROOT / "mobile/src/data/generated/cities.json").read_text(encoding="utf-8"))
        source = json.loads((ROOT / "data/cities.ko.json").read_text(encoding="utf-8"))["cities"]
        self.assertEqual([c["key"] for c in data["cities"]], [c["key"] for c in source])
        self.assertEqual(len({c["key"] for c in source}), 167)
        for city in data["cities"]:
            self.assertTrue(33 < city["lat"] < 39 and 124 < city["lon"] < 132, city["key"])


if __name__ == "__main__":
    unittest.main()
