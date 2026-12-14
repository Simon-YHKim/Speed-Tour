import sqlite3
import unittest
from contextlib import closing
from math import floor
from pathlib import Path


DATABASE = Path(__file__).resolve().parents[2] / 'mobile/src/data/generated/korea-osm.db'


class KoreaBasemapTest(unittest.TestCase):
    def test_urban_and_mountain_viewports_have_offline_layers(self):
        with closing(sqlite3.connect(DATABASE.as_uri() + '?mode=ro', uri=True)) as db:
            self.assertEqual(db.execute('PRAGMA quick_check').fetchone()[0], 'ok')
            for place, lon, lat in [('Seoul', 126.978, 37.5665), ('Gwangdeok', 127.4104784206, 38.0722580501)]:
                for detail, lon_reach, lat_reach in [(0, 0.22, 0.20), (1, 0.09, 0.075)]:
                    with self.subTest(place=place, detail=detail):
                        west, east, south, north = lon - lon_reach, lon + lon_reach, lat - lat_reach, lat + lat_reach
                        cells = [y * 1000 + x for y in range(floor(south * 5), floor(north * 5) + 1)
                                 for x in range(floor(west * 5), floor(east * 5) + 1)]
                        placeholders = ','.join('?' for _ in cells)
                        visible = dict(db.execute(f'''
                            SELECT f.kind, count(*)
                            FROM (SELECT DISTINCT id FROM cells WHERE cell IN ({placeholders})) AS c
                            CROSS JOIN features AS f ON f.id = c.id
                            WHERE f.east >= ? AND f.west <= ? AND f.north >= ? AND f.south <= ?
                              AND f.detail <= ? GROUP BY f.kind
                        ''', (*cells, west * 10000, east * 10000, south * 10000, north * 10000, detail)))
                        self.assertTrue({'road', 'place', 'green', 'stream', 'water'} <= visible.keys(), visible)
                        self.assertEqual('local' in visible, bool(detail))
