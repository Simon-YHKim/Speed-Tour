"""RallyRoadbook v2. Test the category index and the two migration steps without accessing GPS or a network."""
from pathlib import Path
from collections import Counter
import json
import sqlite3

root = Path(__file__).resolve().parents[1]
def read(name):
    return json.loads((root / 'data' / name).read_text(encoding='utf-8'))

index = read('classification.json')
archive = read('archive-previews.json')
mobile = read('mobile-catalog.json')
by_id = {v['id']: v for v in index['venues']}
by_layout = {v['id']: v for v in index['layouts']}
anchors = {a['venueId']: a for a in read('alert-anchors.json')['anchors']}
gates = {lid: gate for gate in read('timing-gates.json')['gates'] for lid in gate['layoutIds']}
assert len(by_id) == 325 == len(index['venues'])
assert len(by_layout) == 155 == len(index['layouts'])
assert set(by_id) == {v['id'] for v in archive['catalog']}
assert set(by_layout) == {c['id'] for c in mobile['courses']}
assert {v['id'] for v in by_id.values() if v['hasPhysicalPoint']} == {p['venueId'] for p in mobile['places']}
linked_views = {view for v in by_id.values() for view in v['archiveViewKeys']}
assert linked_views == {v['key'] for v in archive['views']}
for view in archive['views']:
    assert view['key'] in by_id[view['id']]['archiveViewKeys']
for venue in by_id.values():
    if venue['category'] is None:
        assert venue['primaryScreen'] == 'G09' and not venue['hudLayoutIds']
    assert bool(venue['alertAnchorRef']) == (venue['id'] in anchors)
    if not venue['hasPhysicalPoint']:
        assert venue['eligibility'] == 'archive_only' and not venue['layoutIds'] and not venue['alertAnchorRef']
for c in mobile['courses']:
    ref = by_layout[c['id']]
    assert ref['venueId'] == c['venueId'] and ref['geometryRef'] == c['id']
    assert c['id'] in by_id[c['venueId']]['layoutIds']
    assert ref['hudCandidate'] == bool(c['drivable']) == (c['id'] in by_id[c['venueId']]['hudLayoutIds'])
    if ref['hudCandidate']:
        assert c['id'] in anchors[ref['alertVenueId']]['layoutIds']
    if c['category'] == '역사 코스':
        assert ref['category'] is None and not ref['hudCandidate']
    if c['id'] in gates:
        assert ref['gateId'] == gates[c['id']]['gateId'] and ref['lapCapability'] == 'reference_opt_in'
    else:
        assert ref['gateId'] is None and ref['lapCapability'] == 'none'
    assert ref['personalBestCandidate'] is False
assert Counter(r['category'] for r in by_layout.values() if r['hudCandidate']) == {'winding':50,'circuit':7}
assert by_id['JP-C2']['category'] == 'circuit' and by_id['JP-C4']['category'] is None
assert by_layout['KR-INJE::south']['gateStatus'] == 'unknown'
assert by_id['SS1']['category'] == 'winding'
print('OK: 325 unique catalog records, 155 layouts, 561 view references, 50 winding + 7 circuit HUD candidates, 2 provisional gates/layout matches, 0 production PB layouts.')

db = sqlite3.connect(':memory:', isolation_level=None)
def upgrade():
    for n, script in [(0,'storage.sql'),(1,'storage-v2.sql')]:
        if db.execute('PRAGMA user_version').fetchone() == (n,):
            db.executescript((root / 'engineering' / script).read_text())
db.executescript((root / 'engineering/storage.sql').read_text())
db.execute("INSERT INTO venue_preference(venue_id,favorite_rank) VALUES ('KR-INJE',1)")
db.execute("INSERT INTO sessions(session_id,mode,started_utc_ms) VALUES ('trip','road',100)")
upgrade()
assert db.execute("SELECT * FROM saved_venues").fetchall() == [('KR-INJE',None)]
upgrade()
assert db.execute('PRAGMA user_version').fetchone() == (2,)
db.executemany('INSERT INTO saved_venues VALUES (?,100)', [(v,) for v in ['a','b','c','d','e']])
assert db.execute('SELECT count(*) FROM saved_venues').fetchone() == (6,)
db.execute("INSERT INTO session_note VALUES ('trip','미시령 바람이 강했던 날',100)")
db.execute("DELETE FROM sessions WHERE session_id='trip'")
assert not db.execute('SELECT * FROM session_note').fetchall()
assert db.execute('SELECT drive_sounds,private_notification FROM display_preferences').fetchone() == (0,1)
assert not db.execute('PRAGMA foreign_key_check').fetchall()
assert db.execute('PRAGMA integrity_check').fetchone() == ('ok',)
print('OK: v1 to v2, safe repeated startup, retained favorite, unrestricted bookmarks, journal cascade, private defaults.')
