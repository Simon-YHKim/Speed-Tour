"""Generate the bundled winding catalog and SQLite migrations from the read-only design kit.

Usage: python tools/build_app_data.py [--basemap-source ne_10m_roads.geojson]
Writes the app catalogs and, with an input file, the offline basemap.
"""
import argparse
import contextlib
import datetime
import hashlib
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KIT = ROOT / "_source" / "RallyRoadbook_v2.1"
OUT = ROOT / "mobile" / "src" / "data" / "generated"
SOURCES = ("classification.json", "mobile-catalog.json", "alert-anchors.json")
MIGRATION_FILES = ("storage.sql", "storage-v2.sql", "storage-v3.sql")


def point(p):
    """Source points are [role, label, lat, lon]."""
    return {"label": p[1], "lat": p[2], "lon": p[3]} if p else None


def encode_route(coords):
    """[[lon, lat], ...] with <= 6 decimals -> flat integer microdegree deltas (lossless)."""
    flat, prev = [], (0, 0)
    for lon, lat in coords:
        cur = (round(lon * 1e6), round(lat * 1e6))
        if (cur[0] / 1e6, cur[1] / 1e6) != (lon, lat):
            raise ValueError(f"coordinate has more than 6 decimals: {lon}, {lat}")
        flat += [cur[0] - prev[0], cur[1] - prev[1]]
        prev = cur
    return flat


def decode_route(flat):
    """Inverse of encode_route; mobile/src/data/route.ts does the same in the app."""
    coords, lon, lat = [], 0, 0
    for i in range(0, len(flat), 2):
        lon, lat = lon + flat[i], lat + flat[i + 1]
        coords.append([lon / 1e6, lat / 1e6])
    return coords


def build(kit, generated_at):
    data = Path(kit) / "data"
    raw = {name: (data / name).read_bytes() for name in SOURCES}
    classification, catalog, anchors = (json.loads(raw[n].decode("utf-8")) for n in SOURCES)
    courses = {c["id"]: c for c in catalog["courses"]}
    layouts = {l["id"]: l for l in classification["layouts"]}
    road_anchors = {a["venueId"]: a for a in anchors["anchors"] if a["kind"] == "road"}

    venues = []
    for v in classification["venues"]:
        if v["category"] != "winding":
            continue
        layout_id = v["layoutIds"][0]
        course = courses[layout_id]
        points = course["points"]
        anchor = road_anchors.get(v["id"])
        venues.append({
            "id": v["id"],
            "name": v["name"],
            "region": course.get("region"),
            "summary": course.get("summary"),
            "sourceTags": v["sourceTags"],
            "eligibility": v["eligibility"],
            "journal": layouts[layout_id]["accessMode"] == "winding_journal",
            "layoutId": layout_id,
            "km": course.get("km"),
            "direction": course.get("direction"),
            "directionKnown": course.get("directionKnown", False),
            # No source field marks a road as legal in reverse, so B→A is never offered.
            "reverseAllowed": False,
            "entry": point(next((p for p in points if p[0] == "진입"), None)),
            "exit": point(next((p for p in points if p[0] == "진출"), None)),
            "routeE6Delta": encode_route(course["coords"]),
            "alert": None if anchor is None else {
                "label": anchor["label"], "lat": anchor["latitude"], "lon": anchor["longitude"],
                "radiusM": anchors["defaultRadiusM"], "validUntil": anchor["validUntil"],
            },
            "credit": course.get("credit"),
            "license": course.get("license"),
            "src": course.get("src"),
        })
    venues.sort(key=lambda x: x["id"])

    hashes = ", ".join(f"{n} sha256 {hashlib.sha256(raw[n]).hexdigest()[:12]}" for n in SOURCES)
    return {
        "_generated": f"생성물. 원본 _source/RallyRoadbook_v2.1/data/ {hashes} · 생성 {generated_at}",
        "dataVersion": anchors["dataVersion"],
        "licenses": catalog["licenses"],
        "venues": venues,
    }


def build_migrations(kit, generated_at):
    migrations = []
    for version, name in enumerate(MIGRATION_FILES, start=1):
        raw = (kit / "engineering" / name).read_bytes()
        migrations.append({
            "version": version, "file": name, "sha256": hashlib.sha256(raw).hexdigest(),
            "sql": raw.decode("utf-8"),
        })
    hashes = ", ".join(f"{m['file']} sha256 {m['sha256'][:12]}" for m in migrations)
    return {
        "_generated": f"생성물. 원본 _source/RallyRoadbook_v2.1/engineering/ {hashes} · 생성 {generated_at}",
        "migrations": migrations,
    }


def build_missions(kit, winding):
    data = Path(kit) / "data"
    classification, catalog, anchors = (json.loads((data / n).read_bytes()) for n in SOURCES)
    places = {p["venueId"]: p for p in catalog["places"]}
    gates = {a["venueId"]: a for a in anchors["anchors"] if a["kind"] == "circuit"}
    entries = {w["id"]: w["entry"] for w in winding["venues"]}
    missions = []
    for venue in classification["venues"]:
        kind = venue["category"]
        if kind not in ("winding", "circuit") or not venue["hasPhysicalPoint"]:
            continue
        venue_id = venue["id"]
        place = places[venue_id]
        entry = entries.get(venue_id)
        if gate := gates.get(venue_id):
            entry = {"label": gate["label"], "lat": gate["latitude"], "lon": gate["longitude"]}
        lon, lat = place["anchor"]
        missions.append({
            "id": venue_id, "kind": kind, "name": venue["name"], "country": place["country"],
            "region": place["region"], "summary": place["summary"], "source": place["src"],
            "point": {"lat": entry["lat"], "lon": entry["lon"]} if entry else {"lat": lat, "lon": lon},
            "entryLabel": entry["label"] if entry else None,
            "browseOnly": kind == "circuit" or not entry or venue["eligibility"] != "hud_candidate",
        })
    return {"venues": sorted(missions, key=lambda venue: venue["id"])}


BASEMAP_SHA = "66a0c7b438e92fd124822cc5921cfa11042f48c294ade5e0f03f2c6640fd0248"
BASEMAP_GRID = 2


def build_archive(kit):
    """Drawing coordinates stay in the preview layer. GPS routes require a per-layout grant."""
    def load(name):
        return json.loads((kit / "data" / name).read_bytes())

    preview = load("archive-previews.json")
    catalog = load("mobile-catalog.json")
    places = {p["venueId"]: p for p in catalog["places"]}
    classes = load("classification.json")
    venues = {v["id"]: v for v in classes["venues"]}
    notes = {v["id"]: v for v in load("codriver-catalog.json")["venues"]}
    drawings = {}
    for view in preview["views"]:
        points = view["p"]
        if not points:
            raise ValueError(f"empty drawing: {view['key']}")
        xs, ys = zip(*points)
        frame = [min(xs) - 45, min(ys) - 45, max(xs) - min(xs) + 90, max(ys) - min(ys) + 90]
        drawings[view["key"]] = {
            **{key: view.get(key) for key in ("key", "label", "type", "note", "credit", "license", "src", "dir")},
            "path": "M" + " ".join(f"{x:g},{y:g}" for x, y in points) + ("Z" if view["c"] else ""),
            "frame": " ".join(f"{n:g}" for n in frame),
        }
    archive = []
    for item in preview["catalog"]:
        key = item["id"]
        venue = venues[key]
        place = places.get(key, {})
        archive.append({
            "id": key, "name": item["name"], "country": item["country"], "tags": venue["sourceTags"],
            "category": venue["category"], "hasPoint": venue["hasPhysicalPoint"],
            "summary": place.get("summary") or "", "source": place.get("src") or "",
            "views": [drawings[k] for k in venue["archiveViewKeys"]],
            "live": notes[key]["liveGuidanceApproved"],
        })
    tracks = []
    courses = {c["id"]: c for c in catalog["courses"]}
    for layout in classes["layouts"]:
        if layout["category"] != "circuit" or not layout["hudCandidate"]:
            continue
        course = courses[layout["id"]]
        tracks.append({
            "id": course["id"], "venueId": course["venueId"], "direction": course["direction"],
            "km": course["km"], "gateId": layout["gateId"], "coords": course["coords"],
        })
    return archive, tracks


def build_basemap(path):
    raw = Path(path).read_bytes()
    if hashlib.sha256(raw).hexdigest() != BASEMAP_SHA:
        raise ValueError("Use the pinned Natural Earth v5.1.2 roads GeoJSON")
    lines, cells = [], {}
    for feature in json.loads(raw)["features"]:
        if feature["properties"]["featurecla"] != "Road":
            continue
        geometry = feature["geometry"]
        paths = geometry["coordinates"] if geometry["type"] == "MultiLineString" else [geometry["coordinates"]]
        for coordinates in paths:
            points = []
            for lon, lat, *_ in coordinates:
                coordinate = (round(lon * 1000), round(lat * 1000))
                if not points or coordinate != points[-1]:
                    points.append(coordinate)
            if len(points) < 2:
                continue
            width = BASEMAP_GRID * 1000
            xs, ys = zip(*points)
            x0, x1 = min(xs) // width, max(xs) // width
            y0, y1 = min(ys) // width, max(ys) // width
            index = len(lines)
            for y in range(y0, y1 + 1):
                for x in range(x0, x1 + 1):
                    cells.setdefault(f"{x},{y}", []).append(index)
            deltas = [(points[0][0], points[0][1])] + [(x - u, y - v) for (u, v), (x, y) in zip(points, points[1:])]
            lines.append(" ".join(str(v) for pair in deltas for v in pair))
    return {"source": "Natural Earth 1:10m roads, release v5.1.2", "grid": BASEMAP_GRID, "lines": lines, "cells": cells}


ROAD = ROOT / "data" / "road" / "course-links.json"


def build_road(path, generated_at):
    """Per-course node-link runs for speed limits and traffic, from tools/road_links.py output.

    Links are kept as [from, to, maxKmh, linkId] with from/to as fractions of the course.
    Without the matched file the app gets no road data and hides both features.
    """
    if not path.exists():
        return {"_generated": f"생성물. 원본 없음(data/road/course-links.json) · 생성 {generated_at}",
                "dataset": None, "version": None, "courses": {}}
    raw = path.read_bytes()
    matched = json.loads(raw.decode("utf-8"))
    return {
        "_generated": f"생성물. 원본 data/road/course-links.json sha256 {hashlib.sha256(raw).hexdigest()[:12]} · 생성 {generated_at}",
        "dataset": matched["dataset"], "version": matched["version"],
        "courses": {c["id"]: {
            "coverage": c["coverage"],
            "links": [[l["from"], l["to"], l["maxKmh"], l["id"]] for l in c["links"]],
        } for c in sorted(matched["courses"], key=lambda c: c["id"]) if c["links"]},
    }


CITIES = ROOT / "data" / "cities.ko.json"
OSM_DB = OUT / "korea-osm.db"


def build_cities(cities_path, osm_path, generated_at):
    """Board units with a representative point: the OSM place label of each city or county.

    The point is only a hint for picking the nearest board; the key and the name come from the source list.
    Two counties share a name (고성군); the one in 강원 is the northern label.
    """
    raw = cities_path.read_bytes()
    units = json.loads(raw.decode("utf-8"))["cities"]
    labels = {}
    with contextlib.closing(sqlite3.connect(f"file:{osm_path.as_posix()}?mode=ro", uri=True)) as db:
        for name, path in db.execute("SELECT name, path FROM features WHERE kind = 'place' AND rank >= 8 ORDER BY id"):
            lon, lat = (int(v) / 1e4 for v in path.split()[:2])
            labels.setdefault(name, []).append((lat, lon))
    rows = []
    for unit in units:
        found = labels.get(unit.get("osm", unit["name"]))
        if not found:
            raise SystemExit(f"cities.ko.json: no OSM place label for {unit['key']}")
        if len(found) > 1 and unit["name"] == "고성군":
            lat, lon = max(found) if unit["sido"] == "강원" else min(found)
        else:
            lat, lon = found[0]
        rows.append({"key": unit["key"], "sido": unit["sido"], "name": unit["name"], "lat": lat, "lon": lon})
    return {
        "_generated": f"생성물. 원본 data/cities.ko.json sha256 {hashlib.sha256(raw).hexdigest()[:12]} · 생성 {generated_at}",
        "cities": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--basemap-source", type=Path)
    args = parser.parse_args()
    kst = datetime.timezone(datetime.timedelta(hours=9))
    generated_at = datetime.datetime.now(kst).strftime("%y%m%d %H:%M")
    OUT.mkdir(parents=True, exist_ok=True)
    winding = build(KIT, generated_at)
    archive, tracks = build_archive(KIT)
    files = {"archive.json": {"items": archive}, "trackRoutes.json": {"routes": tracks},
             "winding.json": winding, "migrations.json": build_migrations(KIT, generated_at),
             "road.json": build_road(ROAD, generated_at), "missions.json": build_missions(KIT, winding),
             "cities.json": build_cities(CITIES, OSM_DB, generated_at)}
    if args.basemap_source:
        files["basemap.json"] = build_basemap(args.basemap_source)
    for name, data in files.items():
        path = OUT / name
        if path.exists():
            previous = json.loads(path.read_bytes())
            previous.pop("_generated", None)
            if previous == {key: value for key, value in data.items() if key != "_generated"}:
                continue
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{path.relative_to(ROOT)}: {path.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
