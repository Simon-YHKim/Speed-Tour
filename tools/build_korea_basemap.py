"""Build the offline Korea map from Geofabrik's South Korea free GeoPackage (ODbL)."""

import argparse
import sqlite3
from contextlib import closing
from math import ceil, floor
from pathlib import Path

from shapely import from_wkb
from shapely.geometry.polygon import orient


OUTPUT = Path(__file__).resolve().parents[1] / 'mobile/src/data/generated/korea-osm.db'
DETAIL = 1
AREA_MIN = 0.000008
MAJOR_ROADS = dict(motorway=5, trunk=4, primary=3, secondary=2, tertiary=1)
LOCAL_ROADS = {'unclassified', 'residential', 'living_street'}
PLACES = dict(national_capital=10, city=9, county=8, town=6, suburb=5, island=4, village=3, hamlet=2, peak=1)


def geometry(blob):
    envelope_size = (0, 32, 48, 48, 64)[(blob[3] >> 1) & 7]
    return from_wkb(blob[8 + envelope_size:])


def encode(coords, minimum):
    points = []
    for x, y, *_ in coords:
        point = (round(x * 10000), round(y * 10000))
        if not points or point != points[-1]:
            points.append(point)
    if minimum == 3 and points and points[0] == points[-1]:
        points.pop()
    if len(points) < minimum:
        return ''
    encoded = []
    x0 = y0 = 0
    for x, y in points:
        encoded.extend((str(x - x0), str(y - y0)))
        x0, y0 = x, y
    return ' '.join(encoded)


def rows(source, layer, classes=(), named=False):
    query = f'SELECT fclass, name, geom FROM gis_osm_{layer}_free WHERE geom IS NOT NULL'
    if classes:
        query += ' AND fclass IN (' + ','.join('?' for _ in classes) + ')'
    if named:
        query += " AND name IS NOT NULL AND name <> ''"
    for kind, name, data in source.execute(query, tuple(classes)):
        shape = geometry(data)
        if not shape.is_empty:
            yield kind, name, shape


def features(source):
    links = {road + '_link': priority for road, priority in MAJOR_ROADS.items()}
    roads = {**MAJOR_ROADS, **links}
    for kind, name, line in rows(source, 'roads', set(roads) | LOCAL_ROADS):
        local = kind in LOCAL_ROADS
        length = line.length
        if local and length < (0.0005 if kind == 'unclassified' else 0.0009):
            continue
        path = encode(line.simplify(0.00012, preserve_topology=False).coords, 2)
        if path:
            rank = (roads.get(kind, 0) if kind in MAJOR_ROADS else roads.get(kind, 0) / 2) + min(length * 200, 4)
            detail = DETAIL if local or kind == 'tertiary_link' else 0
            yield 'local' if local else 'road', detail, rank, None, path, line.bounds

    for kind, _, line in rows(source, 'waterways', ('river', 'canal', 'stream')):
        if line.length < 0.002:
            continue
        path = encode(line.simplify(0.00018, preserve_topology=False).coords, 2)
        if path:
            yield 'stream', DETAIL if kind == 'stream' else 0, line.length, None, path, line.bounds

    green = ('forest', 'grass', 'park', 'scrub', 'meadow', 'recreation_ground')
    for category, layer, classes in [('green', 'landuse_a', green), ('water', 'water_a', ())]:
        for _, _, shape in rows(source, layer, classes):
            for polygon in shape.geoms if shape.geom_type == 'MultiPolygon' else (shape,):
                if polygon.area < AREA_MIN:
                    continue
                simplified = orient(polygon.simplify(0.00022))
                exterior = encode(simplified.exterior.coords, 3)
                if exterior:
                    holes = [encode(ring.coords, 3) for ring in simplified.interiors]
                    path = ';'.join([exterior, *filter(None, holes)])
                    yield category, DETAIL if polygon.area < AREA_MIN * 4 else 0, polygon.area, None, path, polygon.bounds

    for layer, classes in [('places', set(PLACES) - {'peak'}), ('natural', ('peak',))]:
        for kind, name, point in rows(source, layer, classes, named=True):
            yield 'place', DETAIL if PLACES[kind] < 4 else 0, PLACES[kind], name, encode(point.coords, 1), point.bounds


def build(source_path, output):
    temporary = output.with_suffix('.building')
    temporary.unlink(missing_ok=True)
    with closing(sqlite3.connect(source_path.as_uri() + '?mode=ro', uri=True)) as source, closing(sqlite3.connect(temporary)) as db:
        db.executescript('''
            PRAGMA user_version = 2;
            CREATE TABLE features (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, detail INTEGER NOT NULL,
                rank REAL NOT NULL, name TEXT, path TEXT NOT NULL,
                west INTEGER NOT NULL, east INTEGER NOT NULL, south INTEGER NOT NULL, north INTEGER NOT NULL);
            CREATE TABLE cells (cell INTEGER NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (cell, id)) WITHOUT ROWID;
        ''')
        for index, (kind, detail, rank, name, path, bounds) in enumerate(features(source), 1):
            west, south, east, north = bounds
            db.execute('INSERT INTO features VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                       (index, kind, detail, rank, name, path, floor(west * 10000), ceil(east * 10000),
                        floor(south * 10000), ceil(north * 10000)))
            db.executemany('INSERT INTO cells VALUES (?, ?)', (
                (y * 1000 + x, index)
                for y in range(floor(south * 5), floor(north * 5) + 1)
                for x in range(floor(west * 5), floor(east * 5) + 1)
            ))
        db.commit()
        assert db.execute('PRAGMA quick_check').fetchone()[0] == 'ok'
        for kind, count in db.execute('SELECT kind, count(*) FROM features GROUP BY kind'):
            print(f'{kind}: {count:,}')
    temporary.replace(output)
    print(f'{output.name}: {output.stat().st_size / 1024 ** 2:.1f} MiB')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Extracted Geofabrik south-korea.gpkg file')
    parser.add_argument('--output', type=Path, default=OUTPUT, help='Output SQLite database')
    options = parser.parse_args()
    build(options.source.resolve(strict=True), options.output)
