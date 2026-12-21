#!/usr/bin/env python3
"""Export only math-verified revisions with explicit active commercial rights."""
from __future__ import annotations
import argparse, hashlib, json, os, sqlite3, tempfile
from datetime import datetime, timezone
from pathlib import Path
SCHEMA_VERSION = "key-question-catalog/1"
def sha256_file(path: Path) -> str:
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''): h.update(block)
    return h.hexdigest()
def export(db_path: Path, out_dir: Path) -> dict:
    uri=f"file:{db_path.resolve()}?mode=ro"
    db=sqlite3.connect(uri,uri=True)
    db.row_factory=sqlite3.Row
    db.execute('PRAGMA query_only=ON')
    try:
        tables={r['name'] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        views={r['name'] for r in db.execute("SELECT name FROM sqlite_master WHERE type='view'")}
        if 'paper_content_rights' not in tables or 'key_question_publishable_revisions' not in views:
            raise RuntimeError('commercial rights migration missing; fail closed')
        rows=db.execute("""SELECT * FROM key_question_publishable_revisions
          ORDER BY city,grade,school_year,school,question_no,revision_id""").fetchall()
        records=[]
        for row in rows:
            item=dict(row)
            payload=json.loads(item.pop('payload_json'))
            if not isinstance(payload,dict) or not isinstance(payload.get('stem_blocks'),list) or not payload['stem_blocks']:
                raise RuntimeError(f"invalid verified payload: {item['revision_id']}")
            item['payload']=payload
            records.append(item)
        schema_version=db.execute('PRAGMA schema_version').fetchone()[0]
        user_version=db.execute('PRAGMA user_version').fetchone()[0]
        manifest={
          'schemaVersion':SCHEMA_VERSION,
          'generatedAt':datetime.now(timezone.utc).isoformat(),
          'sourceDatabase':db_path.name,
          'sourceDatabaseSchemaVersion':schema_version,
          'sourceDatabaseUserVersion':user_version,
          'questionCount':len(records),
          'rightsGate':'active-explicit-commercial-display-and-redistribution',
          'records':records,
        }
        out_dir.mkdir(parents=True,exist_ok=True)
        target=out_dir/'key-question-catalog.json'
        fd,tmp=tempfile.mkstemp(prefix='.key-question-',suffix='.tmp',dir=out_dir)
        try:
            with os.fdopen(fd,'w',encoding='utf-8') as f:
                json.dump(manifest,f,ensure_ascii=False,separators=(',',':'))
                f.flush(); os.fsync(f.fileno())
            os.replace(tmp,target)
        finally:
            if os.path.exists(tmp): os.unlink(tmp)
        return {'path':str(target),'sha256':sha256_file(target),'questionCount':len(records),
                'schemaVersion':SCHEMA_VERSION,'sourceDatabaseSchemaVersion':schema_version,
                'sourceDatabaseUserVersion':user_version}
    finally:
        db.close()
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--db',required=True,type=Path)
    ap.add_argument('--out',required=True,type=Path)
    ap.add_argument('--allow-empty',action='store_true')
    args=ap.parse_args()
    result=export(args.db,args.out)
    if result['questionCount']==0 and not args.allow_empty:
        print(json.dumps({**result,'status':'blocked-empty-catalog'},ensure_ascii=False))
        raise SystemExit(3)
    print(json.dumps({**result,'status':'ok'},ensure_ascii=False))
if __name__ == '__main__': main()
