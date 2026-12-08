"""Match each winding course to links of the standard node-link (표준노드링크) dataset.

The core (`match_course`) is pure geometry on projected metres so it can be tested without
the national dataset. The command line reads the dataset's LINK shapefile, which is not kept
in the repository, and writes data/road/course-links.json. build_app_data.py turns that file
into the app's road data.

    python tools/road_links.py --links <MOCT_LINK.shp>

Needs pyshp only for the command line: `pip install pyshp`. The dataset's projection (Korea Central
Belt 2010 numbers: GRS80, origin 38N 127E, scale 1, false easting 200000, false northing 600000)
is computed here, and the .prj is checked against those numbers before anything is matched.
"""

import argparse
import datetime
import hashlib
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "road" / "course-links.json"

STEP_M = 10.0          # sample spacing along a course
NEAR_M = 25.0          # a sample matches a link segment no further than this
PARALLEL_COS = math.cos(math.radians(35))  # and running the same way within 35 degrees
MIN_RUN_M = 40.0       # shorter runs are snapping noise at junctions


def _densify(line):
    """Samples every STEP_M along `line` as (along_m, x, y, ux, uy) with the unit direction."""
    samples, along = [], 0.0
    for (x1, y1), (x2, y2) in zip(line, line[1:]):
        length = math.hypot(x2 - x1, y2 - y1)
        if length == 0:
            continue
        ux, uy = (x2 - x1) / length, (y2 - y1) / length
        start = (STEP_M - along % STEP_M) % STEP_M if samples else 0.0
        t = start
        while t <= length:
            samples.append((along + t, x1 + ux * t, y1 + uy * t, ux, uy))
            t += STEP_M
        along += length
    return samples, along


def _segments(links):
    for link in links:
        coords = link["xy"]
        for (x1, y1), (x2, y2) in zip(coords, coords[1:]):
            length = math.hypot(x2 - x1, y2 - y1)
            if length > 0:
                yield link, x1, y1, x2, y2, length


def _grid(links, cell):
    grid = {}
    for seg in _segments(links):
        _, x1, y1, x2, y2, _ = seg
        for gx in range(int(min(x1, x2) // cell) - 1, int(max(x1, x2) // cell) + 2):
            for gy in range(int(min(y1, y2) // cell) - 1, int(max(y1, y2) // cell) + 2):
                grid.setdefault((gx, gy), []).append(seg)
    return grid


def match_course(line, links):
    """Links along a course in travel order.

    `line` is the course in projected metres, in the direction it is driven. Each link is a dict
    with `id`, `xy` (projected metres, in the link's own direction), `maxKmh` and `road`.
    Returns (runs, length_m) where each run is {id, fromM, toM, maxKmh, road}.
    """
    samples, length = _densify(line)
    if not samples:
        return [], 0.0
    cell = 100.0
    grid = _grid(links, cell)
    picks = []
    for along, x, y, ux, uy in samples:
        best, best_d = None, NEAR_M
        for link, x1, y1, x2, y2, seg_len in grid.get((int(x // cell), int(y // cell)), ()):
            vx, vy = (x2 - x1) / seg_len, (y2 - y1) / seg_len
            if vx * ux + vy * uy < PARALLEL_COS:
                continue
            t = (x - x1) * vx + (y - y1) * vy
            if t < -2 or t > seg_len + 2:
                continue  # beyond this segment's ends: the neighbouring segment or link takes it
            d = math.hypot(x - (x1 + vx * t), y - (y1 + vy * t))
            if d <= best_d:
                best, best_d = link, d
        picks.append((along, best))

    runs = []
    for along, link in picks:
        key = link["id"] if link else None
        if runs and runs[-1]["key"] == key:
            runs[-1]["toM"] = along
        else:
            runs.append({"key": key, "link": link, "fromM": along, "toM": along})
    # Close each run at the next run's start so the runs tile the course.
    for run, nxt in zip(runs, runs[1:]):
        run["toM"] = nxt["fromM"]
    runs[-1]["toM"] = length

    # Drop short runs (junction snaps) by giving their stretch to a neighbour, then join equal neighbours.
    changed = True
    while changed and len(runs) > 1:
        changed = False
        for i, run in enumerate(runs):
            if run["toM"] - run["fromM"] >= MIN_RUN_M:
                continue
            prev = runs[i - 1] if i > 0 else None
            nxt = runs[i + 1] if i + 1 < len(runs) else None
            keep = prev if prev and (not nxt or prev["toM"] - prev["fromM"] >= nxt["toM"] - nxt["fromM"]) else nxt
            if keep is prev:
                prev["toM"] = run["toM"]
            else:
                nxt["fromM"] = run["fromM"]
            del runs[i]
            changed = True
            break
        joined = []
        for run in runs:
            if joined and joined[-1]["key"] == run["key"]:
                joined[-1]["toM"] = run["toM"]
            else:
                joined.append(run)
        runs = joined

    return [{
        "id": run["key"], "fromM": run["fromM"], "toM": run["toM"],
        "maxKmh": run["link"]["maxKmh"], "road": run["link"]["road"],
    } for run in runs if run["key"] is not None], length


def course_record(course_id, runs, length):
    matched = sum(r["toM"] - r["fromM"] for r in runs)
    return {
        "id": course_id,
        "coverage": round(matched / length, 3) if length else 0,
        # Fractions of the course, so the app's own length (a sphere) and this projection agree.
        "links": [{
            "id": r["id"], "from": round(r["fromM"] / length, 4), "to": round(r["toM"] / length, 4),
            "maxKmh": r["maxKmh"], "road": r["road"],
        } for r in runs],
    }


# GRS80 Transverse Mercator, Snyder (1987) eq. 8-9 to 8-11. Sub-millimetre within a few degrees of 127E.
_A = 6378137.0
_F = 1 / 298.257222101
_E2 = 2 * _F - _F * _F
_EP2 = _E2 / (1 - _E2)
_LAT0, _LON0, _K0, _FE, _FN = 38.0, 127.0, 1.0, 200000.0, 600000.0
PRJ_PARAMETERS = {"false_easting": _FE, "false_northing": _FN, "central_meridian": _LON0,
                  "scale_factor": _K0, "latitude_of_origin": _LAT0}


def _meridian(phi):
    e2, e4, e6 = _E2, _E2 ** 2, _E2 ** 3
    return _A * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
                 - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi)
                 + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi)
                 - (35 * e6 / 3072) * math.sin(6 * phi))


def to_central_belt(lon, lat):
    """WGS84/GRS80 longitude and latitude to the dataset's projected metres (x east, y north)."""
    phi, lam = math.radians(lat), math.radians(lon)
    sin, cos, tan = math.sin(phi), math.cos(phi), math.tan(phi)
    n = _A / math.sqrt(1 - _E2 * sin * sin)
    t, c = tan * tan, _EP2 * cos * cos
    a = (lam - math.radians(_LON0)) * cos
    x = _FE + _K0 * n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * _EP2) * a ** 5 / 120)
    y = _FN + _K0 * (_meridian(phi) - _meridian(math.radians(_LAT0)) + n * tan * (
        a * a / 2 + (5 - t + 9 * c + 4 * c * c) * a ** 4 / 24
        + (61 - 58 * t + t * t + 600 * c - 330 * _EP2) * a ** 6 / 720))
    return x, y


def check_prj(text):
    """Stop unless the .prj is GRS80 Transverse Mercator with exactly this script's parameters."""
    found = {name.lower(): float(value) for name, value in
             re.findall(r'PARAMETER\[\s*"([^"]+)"\s*,\s*([-+0-9.eE]+)\s*\]', text)}
    wrong = [name for name, value in PRJ_PARAMETERS.items()
             if name not in found or abs(found[name] - value) > 1e-9]
    if "GRS_1980" not in text or 'PROJECTION["Transverse_Mercator"]' not in text or wrong:
        raise SystemExit(f"The LINK .prj is not the projection this script computes (check {wrong or 'datum'}).")


def _read_links(shp_path, boxes):
    """Links whose bounding box meets any course box, grouped by course id."""
    import shapefile  # pyshp

    reader = shapefile.Reader(str(shp_path), encoding="cp949")
    names = [f[0] for f in reader.fields[1:]]
    grouped = {course_id: [] for course_id in boxes}
    for shape_rec in reader.iterShapeRecords():
        sx1, sy1, sx2, sy2 = shape_rec.shape.bbox
        hits = [cid for cid, (minx, miny, maxx, maxy) in boxes.items()
                if not (sx2 < minx or sx1 > maxx or sy2 < miny or sy1 > maxy)]
        if not hits:
            continue
        rec = dict(zip(names, shape_rec.record))
        speed = rec.get("MAX_SPD")
        link = {
            "id": str(rec["LINK_ID"]).strip(),
            "xy": [tuple(p) for p in shape_rec.shape.points],
            "maxKmh": int(speed) if speed and int(speed) > 0 else None,
            "road": (rec.get("ROAD_NAME") or "").strip() or None,
        }
        for cid in hits:
            grouped[cid].append(link)
    return grouped


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--links", required=True, type=Path, help="LINK shapefile (.shp) of the node-link dataset")
    parser.add_argument("--kit", type=Path, default=ROOT / "_source" / "RallyRoadbook_v2.1")
    parser.add_argument("--version", required=True, help="dataset version shown in the app, such as 2026-12-01")
    args = parser.parse_args()
    check_prj(args.links.with_suffix(".prj").read_text(encoding="utf-8", errors="replace"))

    data = args.kit / "data"
    classification = json.loads((data / "classification.json").read_text(encoding="utf-8"))
    catalog = json.loads((data / "mobile-catalog.json").read_text(encoding="utf-8"))
    courses = {c["id"]: c for c in catalog["courses"]}
    lines = {}
    for v in classification["venues"]:
        if v["category"] == "winding":
            lines[v["id"]] = [to_central_belt(lon, lat) for lon, lat in courses[v["layoutIds"][0]]["coords"]]
    boxes = {cid: (min(x for x, _ in line) - 100, min(y for _, y in line) - 100,
                   max(x for x, _ in line) + 100, max(y for _, y in line) + 100) for cid, line in lines.items()}
    near = _read_links(args.links, boxes)

    records = []
    for course_id in sorted(lines):
        runs, length = match_course(lines[course_id], near[course_id])
        records.append(course_record(course_id, runs, length))

    digest = hashlib.sha256(args.links.read_bytes()).hexdigest()[:12]
    stamp = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%y%m%d %H:%M")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "_generated": f"생성물. 원본 {args.links.name} sha256 {digest} · 생성 {stamp}",
        "dataset": "표준노드링크", "version": args.version,
        "courses": records,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    matched = sum(1 for r in records if r["coverage"] >= 0.8)
    print(f"wrote {OUT} · {len(records)} courses · {matched} with coverage >= 80%")


if __name__ == "__main__":
    main()
