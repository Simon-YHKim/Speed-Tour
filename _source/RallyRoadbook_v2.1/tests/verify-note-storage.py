"""Local migration contract for code-driver preferences and replay protection."""
import json
import sqlite3
from pathlib import Path
base=Path(__file__).resolve().parents[1]
db=sqlite3.connect(':memory:',isolation_level=None)
def migrate(limit):
 for version,name in enumerate(('storage.sql','storage-v2.sql','storage-v3.sql')):
  if version<limit and db.execute('PRAGMA user_version').fetchone()==(version,):
   db.executescript((base/'engineering'/name).read_text())
migrate(2)
db.execute("INSERT INTO saved_venues VALUES('SS1', 10)")
db.execute("INSERT INTO sessions(session_id,mode,venue_id,layout_id,layout_version,direction,started_utc_ms) VALUES('s','road','SS1','SS1::road','v','AB',1)")
migrate(3);migrate(3)
assert db.execute('SELECT venue_id FROM saved_venues').fetchone()==('SS1',)
assert db.execute('SELECT kind,output,lead FROM codriver_preferences ORDER BY kind').fetchall()==[('circuit','visual','normal'),('road','visual','normal')]
def rejects(query):
 try:db.execute(query)
 except sqlite3.IntegrityError:return
 raise AssertionError(query)
rejects("INSERT INTO codriver_checkpoint VALUES('s','v1','wrong','AB',1,NULL,1)")
db.execute("INSERT INTO codriver_checkpoint VALUES('s','v1','SS1::road','AB',1,NULL,1)")
rejects("UPDATE codriver_checkpoint SET pass_ordinal=4")
event=json.dumps(['codriver','v1','SS1::road','AB',1,'feature-1'],separators=(',',':'))
q="INSERT INTO session_applied_event(session_id,event_key) VALUES (?,?) ON CONFLICT(session_id,event_key) DO NOTHING"
db.execute('BEGIN IMMEDIATE')
assert db.execute(q,('s',event)).rowcount==1
assert db.execute(q,('s',event)).rowcount==0
db.execute('UPDATE codriver_checkpoint SET progress_m=220, needs_reacquire=0')
db.execute('COMMIT')
rejects("UPDATE codriver_checkpoint SET pack_revision='v2'")
db.execute("UPDATE sessions SET status='completed',ended_utc_ms=10 WHERE session_id='s'")
rejects("UPDATE codriver_checkpoint SET progress_m=250")
db.execute("DELETE FROM sessions WHERE session_id='s'")
assert db.execute('SELECT count(*) FROM codriver_checkpoint').fetchone()==(0,)
assert db.execute('SELECT count(*) FROM session_applied_event').fetchone()==(0,)
print('OK: v2→v3 migration, v2 preservation, defaults, idempotent cue claim, progress and cascade.')
