"""Generate the phase-1 winding data the app bundles, from the read-only design kit.

Usage (from the repo root):  python tools/build_app_data.py
Writes mobile/src/data/generated/winding.json. Never edit that file by hand: change
the kit under _source/ (or this script) and run it again.
"""
import datetime
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KIT = ROOT / "_source" / "RallyRoadbook_v2.1"
OUT = ROOT / "mobile" / "src" / "data" / "generated" / "winding.json"
SOURCES = ("classification.json", "mobile-catalog.json", "alert-anchors.json")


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


def main():
    kst = datetime.timezone(datetime.timedelta(hours=9))
    out = build(KIT, datetime.datetime.now(kst).strftime("%y%m%d %H:%M"))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {len(out['venues'])} venues, {OUT.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
