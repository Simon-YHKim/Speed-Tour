"""Generate the bundled winding catalog and SQLite migrations from the read-only design kit.

Usage (from the repo root):  python tools/build_app_data.py
Writes winding.json, migrations.json and road.json under mobile/src/data/generated/.
"""
import datetime
import hashlib
import json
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


def main():
    kst = datetime.timezone(datetime.timedelta(hours=9))
    generated_at = datetime.datetime.now(kst).strftime("%y%m%d %H:%M")
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in (("winding.json", build(KIT, generated_at)),
                       ("migrations.json", build_migrations(KIT, generated_at)),
                       ("road.json", build_road(ROAD, generated_at))):
        path = OUT / name
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{path.relative_to(ROOT)}: {path.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
