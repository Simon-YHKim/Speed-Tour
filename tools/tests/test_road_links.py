"""road_links: matching a course to node-link links on projected metres."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import road_links  # noqa: E402


def link(link_id, xy, max_kmh=60, road="국도44호선"):
    return {"id": link_id, "xy": xy, "maxKmh": max_kmh, "road": road}


class MatchCourseTest(unittest.TestCase):
    def test_follows_the_links_in_travel_order(self):
        course = [(0, 0), (1000, 0)]
        links = [link("A", [(0, 3), (600, 3)], 60), link("B", [(600, 3), (1000, 3)], 80)]
        runs, length = road_links.match_course(course, links)
        self.assertEqual(length, 1000)
        self.assertEqual([r["id"] for r in runs], ["A", "B"])
        self.assertAlmostEqual(runs[0]["fromM"], 0)
        self.assertAlmostEqual(runs[0]["toM"], 600, delta=road_links.STEP_M)
        self.assertEqual(runs[1]["toM"], 1000)
        self.assertEqual([r["maxKmh"] for r in runs], [60, 80])

    def test_picks_the_link_that_runs_the_same_way(self):
        # Node-link roads have one link per direction on the same geometry.
        course = [(0, 0), (500, 0)]
        links = [link("back", [(500, 0), (0, 0)], 50), link("ahead", [(0, 0), (500, 0)], 70)]
        runs, _ = road_links.match_course(course, links)
        self.assertEqual([r["id"] for r in runs], ["ahead"])

    def test_leaves_unmatched_stretches_out(self):
        course = [(0, 0), (1000, 0)]
        runs, length = road_links.match_course(course, [link("A", [(0, 0), (400, 0)])])
        record = road_links.course_record("SS1", runs, length)
        self.assertEqual(record["links"][0]["id"], "A")
        self.assertAlmostEqual(record["coverage"], 0.4, delta=0.02)
        self.assertEqual(record["links"][0]["from"], 0)

    def test_ignores_a_short_snap_onto_a_crossing_road(self):
        course = [(0, 0), (1000, 0)]
        links = [
            link("main", [(0, 0), (1000, 0)], 60),
            # A side road joining at 500 m, running almost the same way for 20 m.
            link("side", [(490, 4), (510, 5)], 30),
        ]
        runs, _ = road_links.match_course(course, links)
        self.assertEqual([r["id"] for r in runs], ["main"])

    def test_ignores_links_further_than_the_match_distance(self):
        course = [(0, 0), (300, 0)]
        runs, length = road_links.match_course(course, [link("far", [(0, 60), (300, 60)])])
        self.assertEqual(runs, [])
        self.assertEqual(road_links.course_record("X", runs, length)["coverage"], 0)


class ProjectionTest(unittest.TestCase):
    def test_origin_and_scale_of_the_central_belt(self):
        self.assertEqual(road_links.to_central_belt(127, 38), (200000.0, 600000.0))
        east, north = road_links.to_central_belt(127.0, 38.2)
        self.assertAlmostEqual(east, 200000, places=3)
        self.assertAlmostEqual(north - 600000, 22195, delta=5)  # 0.2 degree of meridian arc at 38N
        west, _ = road_links.to_central_belt(126.0, 38.0)
        far_east, _ = road_links.to_central_belt(128.0, 38.0)
        self.assertAlmostEqual(far_east - 200000, 200000 - west, places=3)

    def test_refuses_another_projection(self):
        with self.assertRaises(SystemExit):
            road_links.check_prj('PROJCS["UTM-K",GEOGCS["GRS_1980"],PARAMETER["Central_Meridian",127.5]]')

    def test_prj_numbers_are_compared_as_numbers(self):
        real = ('PROJCS["ITRF2000_Central_Belt_60",GEOGCS["GCS_ITRF_2000",DATUM["D_ITRF_2000",'
                'SPHEROID["GRS_1980",6378137.0,298.257222101]]],PROJECTION["Transverse_Mercator"],'
                'PARAMETER["False_Easting",200000.0],PARAMETER["False_Northing",600000.0],'
                'PARAMETER["Central_Meridian",127.0],PARAMETER["Scale_Factor",1.0],'
                'PARAMETER["Latitude_Of_Origin",38.0],UNIT["Meter",1.0]]')
        road_links.check_prj(real)
        for wrong in (real.replace("127.0]", "127.5]"), real.replace('"Scale_Factor",1.0', '"Scale_Factor",0.9996'),
                      real.replace("600000.0", "1600000.0"), real.replace('"Latitude_Of_Origin",38.0', '"Latitude_Of_Origin",38.5')):
            with self.assertRaises(SystemExit):
                road_links.check_prj(wrong)


class BuildRoadTest(unittest.TestCase):
    def test_without_matched_links_the_app_gets_no_road_data(self):
        import build_app_data
        out = build_app_data.build_road(ROOT / "data" / "road" / "missing.json", "261208 10:30")
        self.assertEqual(out["courses"], {})
        self.assertIn("원본 없음", out["_generated"])

    def test_keeps_runs_as_course_fractions_with_the_source_hash(self):
        import json
        import tempfile
        import build_app_data
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "course-links.json"
            path.write_text(json.dumps({"dataset": "표준노드링크", "version": "2026-10", "courses": [
                {"id": "SS2", "coverage": 0.5, "links": []},
                {"id": "SS1", "coverage": 0.9, "links": [{"id": "L1", "from": 0, "to": 0.9, "maxKmh": 60, "road": None}]},
            ]}), encoding="utf-8")
            out = build_app_data.build_road(path, "261208 10:30")
        self.assertEqual(list(out["courses"]), ["SS1"])  # SS2 matched no link
        self.assertEqual(out["courses"]["SS1"], {"coverage": 0.9, "links": [[0, 0.9, 60, "L1"]]})
        self.assertRegex(out["_generated"], r"sha256 [0-9a-f]{12}")


if __name__ == "__main__":
    unittest.main()
