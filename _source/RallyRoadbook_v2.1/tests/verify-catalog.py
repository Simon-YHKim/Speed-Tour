"""Offline checks for the packaged public catalog. Python 3 standard library."""
from pathlib import Path
import json
from collections import Counter

root=Path(__file__).resolve().parents[1]
def data(name):
    return json.loads((root/'data'/name).read_text(encoding='utf-8'))
catalog=data('mobile-catalog.json')
courses={c['id']:c for c in catalog['courses']}
places={v['venueId']:v for v in catalog['places']}
archive=data('archive-previews.json')
assert len(places)==259 and len(courses)==155
assert sum(len(p['points']) for p in places.values())==393
assert len(archive['catalog'])==325 and sum(bool(x['hasPhysicalPoint']) for x in archive['catalog'])==259
assert len(archive['views'])==561 and len({x['key'] for x in archive['views']})==561
assert all(c['venueId'] in places and len(c['coords'])>=2 for c in courses.values())
assert all(-180<=lon<=180 and -90<=lat<=90 for c in courses.values() for lon,lat in c['coords'])
anchors=data('alert-anchors.json')['anchors']
assert len({a['venueId'] for a in anchors})==len(anchors)==55
assert {i for a in anchors for i in a['layoutIds']}=={k for k,c in courses.items() if c['drivable']}
assert sum(c['drivable'] for c in courses.values())==57
assert Counter(x['kind'] for x in anchors)=={'road':50,'circuit':5}
for a in anchors:
    assert not any(token in a['role'] for token in ('계측','피트','랩','관람'))
    assert any((p[0],p[1],p[2],p[3])==(a['role'],a['label'],a['latitude'],a['longitude']) for p in places[a['venueId']]['points'])
    assert a['sourceUrls']
gates=data('timing-gates.json');gate=gates['gates'][0]
assert gate['status']=='provisional' and not gate['fieldValidated']
assert set(gate['layoutIds'])=={'KR-INJE::full','KR-INJE::north'}
assert gates['explicitUnknownLayouts'][0]['layoutId']=='KR-INJE::south'
assert gate == json.loads((root/'tests/timing-fixtures.json').read_text(encoding='utf-8'))['gate']
s=json.loads((root/'tests/ui-examples.json').read_text(encoding='utf-8'))
assert s['road']['elapsedMs']==sum(s['road'][v] for v in ['movingMs','stoppedMs','unknownMs'])
assert s['source']=='demo' and all(not l['pbEligible'] for l in s['circuit']['laps'])
print('OK: 325 catalog items, 259 physical venues, 393 pins, 155 geographic paths, 55 notification anchors, 57 HUD layouts, two provisional Inje timing layouts.')
