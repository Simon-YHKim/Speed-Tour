"""Cross-check the entire v2.1.0 candidate release against its independent input datasets.

Run from any directory with Python 3. Uses the standard library; does not rewrite files.
"""
from pathlib import Path
from bisect import bisect_right
from collections import Counter
import json
import math

DATA = Path(__file__).resolve().parents[1] / "data"


def unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        assert key not in result, f"duplicate JSON key: {key}"
        result[key] = value
    return result


def read(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"), object_pairs_hook=unique_pairs)


def by_id(rows, key):
    result = {r[key]: r for r in rows}
    assert len(result) == len(rows), f"repeated {key} in source rows"
    return result


def metric(source):
    # Keep the right-handed, east/north coordinate convention. Raw drawing XY has downward Y.
    lon0, lat0 = source[0]
    lat_mean = math.radians(sum(p[1] for p in source) / len(source))
    return [(6371008.8 * math.cos(lat_mean) * math.radians((lon - lon0 + 180) % 360 - 180),
             6371008.8 * math.radians(lat - lat0)) for lon, lat in source]


def geometry(original, wrap):
    points = []
    for pt in original:
        if not points or math.dist(points[-1], pt) > .0001:
            points.append(pt)
    assert len(points) >= 2
    if wrap and math.dist(points[-1], points[0]) > .0001:
        points.append(points[0])
    distances = [0.]
    for a, b in zip(points, points[1:]):
        distances.append(distances[-1] + math.dist(a, b))
    return points, distances


def point_at(points, distances, chainage, wrap):
    if wrap:
        chainage %= distances[-1]
    chainage = max(0., min(distances[-1], chainage))
    i = max(0, min(len(points)-2, bisect_right(distances, chainage)-1))
    a, b = points[i], points[i+1]
    ratio = (chainage-distances[i]) / (distances[i+1]-distances[i])
    return a[0] + (b[0]-a[0])*ratio, a[1] + (b[1]-a[1])*ratio


def side(a, p, b):
    cross = (p[0]-a[0])*(b[1]-p[1]) - (p[1]-a[1])*(b[0]-p[0])
    assert cross != 0, "candidate on a collinear triplet"
    return "L" if cross > 0 else "R"


def check_layout(key, layout, view, physical):
    assert layout["venueId"] == view["id"] and layout["label"] == view["label"]
    assert layout["sourceType"] == view["type"]
    for a, b in (("source","src"), ("credit","credit"), ("license","license")):
        assert layout[a] and layout[a] == view[b], (key,a)
    assert layout["sourceRefs"] == (view.get("sources") or [])
    assert layout["sourceDirection"] == (view.get("dir") or "")
    assert layout["referenceDirectionKnown"] == bool(physical["directionKnown"] if physical else view.get("d"))
    assert layout["startKnown"] == bool(physical["startKnown"] if physical else view.get("s"))
    assert layout["modeHudCandidate"] == bool(physical and physical["drivable"])
    assert layout["closed"] == bool(view.get("c"))
    assert layout["reversePreview"] == bool(physical and physical["type"] == "실제 도로")
    assert layout["basis"] == ("geographic" if physical else "drawing")
    assert layout["liveGuidanceApproved"] is False
    original = metric(physical["coords"]) if physical else [(x,-y) for x,y in view["p"]]
    basepts, basedist = geometry(original, False)
    original_length = basedist[-1]
    window = max(10, min(32, original_length/160)) if physical else original_length/145
    should_wrap = bool(view.get("c")) and math.dist(basepts[0],basepts[-1]) <= max(1.6*window,.008*original_length)
    assert should_wrap == layout["wrapAnalyzed"], key
    pts, dist = geometry(original, should_wrap)
    total = dist[-1]
    if physical:
        assert abs(layout["lineLengthM"] - total) <= .050001, key
    else:
        assert layout["lineLengthM"] is None, key
    xs, ys = zip(*pts)
    width, height = max(xs)-min(xs), max(ys)-min(ys)
    scale = min(286 / max(width,1e-7), 153 / max(height,1e-7))
    origin_x, origin_y = (310-width*scale)/2, (177-height*scale)/2
    def to_plot(pt):
        return (origin_x+(pt[0]-min_x)*scale, origin_y+(max_y-pt[1])*scale)
    min_x, max_y = min(xs), max(ys)
    def bounded(pt):
        return len(pt) == 2 and all(math.isfinite(v) for v in pt) and 0<=pt[0]<=310 and 0<=pt[1]<=177
    assert len(layout["plot"]) >= 2 and all(bounded(p) for p in layout["plot"])
    assert math.dist(to_plot(pts[0]), layout["plot"][0]) < .08
    assert math.dist(to_plot(pts[-1]), layout["plot"][-1]) < .08
    last = -1
    for i,n in enumerate(layout["notes"],1):
        assert n["id"] == f"g{i:03d}", (key,i)
        assert n["k"] in ("굽이","큰 굽이") and n["s"] in ("L","R") and bounded(n["xy"]), (key,i)
        assert math.isfinite(n["p"]) and 0 <= n["p"] < 1 and n["p"] > last,(key,i)
        last = n["p"]
        s = n["p"]*total
        a, p, b = [point_at(pts,dist,s+delta,should_wrap) for delta in (-window,0,window)]
        assert math.dist(to_plot(p), n["xy"]) < .12, (key,i,"candidate marker off original path")
        assert side(a,p,b) == n["s"], (key,i,"turn disagrees with oriented path")
        if layout["reversePreview"]:
            assert side(b,p,a) != n["s"], (key,i,"reverse turn was not inverted")
    if layout["reversePreview"]:
        reversed_positions = [1-n["p"] for n in reversed(layout["notes"])]
        assert reversed_positions == sorted(reversed_positions)
        assert all(math.isclose((1-y)*total,n["p"]*total,abs_tol=.000001)
                   for n,y in zip(reversed(layout["notes"]),reversed_positions))


def main():
    source = read("archive-previews.json")
    venues, views = by_id(source["catalog"], "id"), by_id(source["views"], "key")
    physical = by_id(read("mobile-catalog.json")["courses"],"id")
    classification = by_id(read("classification.json")["venues"],"id")
    index, candidates = read("codriver-catalog.json"), read("codriver-candidates.json")
    output, layouts = by_id(index["venues"],"id"), candidates["layouts"]
    assert len(venues)==325 and len(views)==561 and len(physical)==155
    assert set(output)==set(venues)==set(classification) and set(layouts)==set(views)
    assert set(physical) <= set(views)
    used = Counter()
    statuses = Counter()
    for k,v in output.items():
        ref, cls = venues[k], classification[k]
        assert all(v[att] == ref[att] for att in ("name","country","tags","hasPhysicalPoint"))
        assert v["category"] == cls["category"] and v["liveGuidanceApproved"] is False
        keys = v["layoutKeys"]
        assert keys == cls["archiveViewKeys"] and v["hudKeys"] == cls["hudLayoutIds"]
        assert all(layouts[t]["venueId"]==k for t in keys)
        assert v["candidateCount"] == sum(len(layouts[t]["notes"]) for t in keys)
        expected = "geo" if any(t in physical for t in keys) else "drawing" if keys else "pin" if ref["hasPhysicalPoint"] else "metadata"
        assert v["status"] == expected
        statuses[v["status"]] += 1
        used.update(keys)
    assert used == Counter(views.keys()), "layout lost, assigned twice, or attached to wrong venue"
    for key,layout in layouts.items():
        check_layout(key,layout,views[key],physical.get(key))
    expected_stats = {
        "venues":len(output), "layouts":len(layouts), "byVenueStatus":dict(statuses),
        "byGeometryBasis":dict(Counter(l["basis"] for l in layouts.values())),
        "layoutsWithCandidates":sum(bool(l["notes"]) for l in layouts.values()),
        "notes":sum(len(l["notes"]) for l in layouts.values()),
        "hudCandidateLayouts":sum(l["modeHudCandidate"] for l in layouts.values()), "approvedLiveNotePacks":0,
        "ambiguousTurnsExcluded":sum(c["ambiguousTurnsExcluded"] for c in layouts.values()),
    }
    assert index["stats"] == candidates["stats"] == expected_stats
    assert index["confidence"] == candidates["confidence"] == "unreviewed_draft"
    assert statuses=={"geo":137,"drawing":64,"pin":82,"metadata":42}
    assert expected_stats["byGeometryBasis"]=={"geographic":155,"drawing":406}
    assert sum(len(v["layoutKeys"])==0 for v in output.values())==124
    assert sum(len(v["tags"])>1 for v in output.values())==21
    assert expected_stats["layoutsWithCandidates"]==550 and expected_stats["notes"]==9769
    assert expected_stats["hudCandidateLayouts"]==57
    assert expected_stats["ambiguousTurnsExcluded"]==3 and layouts["JP09::road"]["ambiguousTurnsExcluded"]==3
    for k, count in (("SS1::road",89),("KR-INJE::full",18),("KR-INJE::north",11),("KR-INJE::south",7),
                     ("F1-indianapolis::historical-geo-indianapolis-1",0)):
        assert len(layouts[k]["notes"])==count
    assert layouts["SS1::road"]["notes"][0]["s"]=="R" and layouts["KR-INJE::full"]["notes"][0]["s"]=="R"
    assert layouts["KR-INJE::south"]["modeHudCandidate"] is False
    assert sum(l["reversePreview"] for l in layouts.values())==54
    print("OK: 325 venues; 561 unique input and output keys; 137 geo / 64 drawing / 82 pin / 42 metadata.")
    print("OK: 9,769 projected markers, exact source direction and provenance, independently checked turn signs; 54 reversible preview shapes.")
    print("OK: 550 candidate-bearing layouts, 11 below threshold, 124 venues without geometry, 0 live approvals.")

if __name__ == "__main__":
    main()
