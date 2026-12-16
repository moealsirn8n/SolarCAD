"""One PostgreSQL queue. Writers and readers never receive the export service credentials."""
import base64
import hashlib
import sys
import time
import uuid
from pathlib import Path
import psycopg
from psycopg.rows import dict_row

heartbeat = Path('/tmp/solarcad-exporter')
if '--check' in sys.argv:
    sys.exit(0 if heartbeat.exists() and time.time() - heartbeat.stat().st_mtime < 60 else 1)

from render import generate, ExportError

# A row lock claims a job once, even when two workers start together.
# Only the current lease may report progress or commit the artifact.
CLAIM = """
WITH candidate AS (
 SELECT q.id FROM design_exports q
 WHERE (state='queued' OR (state='running' AND claimed < now()-interval '45 seconds'))
 AND expires>now() AND attempts<3
 -- Give the next turn to the tenant served least recently, then use FIFO.
 ORDER BY (SELECT p.claimed FROM design_exports p WHERE p.org_id=q.org_id AND p.claimed IS NOT NULL
           ORDER BY p.claimed DESC LIMIT 1) NULLS FIRST, q.created, q.id
 FOR UPDATE OF q SKIP LOCKED LIMIT 1
)
UPDATE design_exports SET state='running',progress=greatest(5,progress),attempts=attempts+1,
 claimed=now(),lease=%s,message='Preparing sheets' FROM candidate
 WHERE design_exports.id=candidate.id RETURNING design_exports.id,manifest,payload
"""

class Cancelled(Exception):
    pass

def process(db, job, lease):
    key = (job['id'], lease)
    def progress(n, message):
        heartbeat.touch()
        if not db.execute("""UPDATE design_exports SET claimed=now(),progress=greatest(progress,%s),message=%s
          WHERE id=%s AND lease=%s AND state='running' AND expires>now()""", (n, message, *key)).rowcount:
            raise Cancelled()

    try:
        data = generate(job['manifest'], job['payload'], progress)
        if len(data) > 32 * 1024 * 1024:
            raise ExportError('File exceeds 32 MB. Choose fewer sheets.')
        progress(96, 'Checking file')
        db.execute("""UPDATE design_exports SET state='ready',progress=100,lease=NULL,message='',
            payload=NULL,sha=%s,bytes=%s,content=%s
            WHERE id=%s AND lease=%s AND state='running' AND expires>now()""",
            (hashlib.sha256(data).hexdigest(), len(data), base64.b64encode(data).decode(), *key))
    except Cancelled:
        return
    except psycopg.Error as exc:
        if exc.sqlstate != 'P4209':
            raise
        db.execute("UPDATE design_exports SET state='failed',lease=NULL,message='Storage limit reached. Free space or check Billing.' WHERE id=%s AND lease=%s", key)
    except Exception as exc:
        print('Export failed', job['id'], type(exc).__name__)
        msg = str(exc) if isinstance(exc, ExportError) else 'Rendering failed. Check the source and try again.'
        db.execute("UPDATE design_exports SET state='failed',lease=NULL,message=%s WHERE id=%s AND lease=%s",
                   (msg, *key))

def serve(db):
    sweep = 0
    while True:
        if time.monotonic() >= sweep:
            db.execute("""UPDATE design_exports SET state='expired',lease=NULL,payload=NULL,content=NULL,message=''
                WHERE state NOT IN ('expired','deleted') AND expires<=now()""")
            db.execute("""UPDATE design_exports SET state='failed',lease=NULL,message='Worker interrupted. Retry the export.'
                WHERE state='running' AND attempts>=3 AND claimed<now()-interval '45 seconds'""")
            sweep = time.monotonic()+15
        lease = uuid.uuid4()
        job = db.execute(CLAIM, (lease,)).fetchone()
        heartbeat.touch()
        if job:
            process(db, job, lease)
        else:
            time.sleep(.6)

while True:
    try:
        with psycopg.connect(autocommit=True, connect_timeout=5, row_factory=dict_row) as conn:
            serve(conn)
    except psycopg.Error as e:
        print('Export database unavailable', type(e).__name__, e.sqlstate)
        time.sleep(3)
