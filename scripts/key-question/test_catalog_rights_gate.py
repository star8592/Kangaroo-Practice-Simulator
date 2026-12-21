#!/usr/bin/env python3
import hashlib, importlib.util, json, sqlite3, tempfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
MIGRATION=ROOT/'ops/key-question/catalog/001_paper_content_rights.sql'
EXPORTER=ROOT/'scripts/key-question/export_verified_catalog.py'
SOURCE=Path('/mnt/disk1/EducationCorpus/K12_Math_Corpus/catalog.sqlite')
spec=importlib.util.spec_from_file_location('keyq_export',EXPORTER)
mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)

with tempfile.TemporaryDirectory(prefix='keyq-rights-test-') as td:
    dbpath=Path(td)/'fixture.sqlite'
    src=sqlite3.connect(f'file:{SOURCE}?mode=ro',uri=True)
    dst=sqlite3.connect(dbpath)
    src.backup(dst); src.close(); dst.close()

    db=sqlite3.connect(dbpath)
    db.execute('PRAGMA foreign_keys=ON')
    review_migration=(ROOT/'ops/key-question/catalog/002_independent_review_checks.sql').read_text()
    db.executescript(review_migration)
    db.executescript(review_migration)
    db.executescript(MIGRATION.read_text())
    db.executescript(MIGRATION.read_text())
    assert db.execute('select count(*) from key_question_publishable_revisions').fetchone()[0]==0

    paper='fixture-paper-rights'
    question='fixture-question-rights'
    source_sha='a'*64
    payload={'stem_blocks':[{'kind':'text','text':'1+1=?'}],'options':[],'figures':[],'answer':'2'}
    payload_json=json.dumps(payload,separators=(',',':'))
    payload_sha=hashlib.sha256(payload_json.encode()).hexdigest()
    revision='fixture-revision-rights'
    db.execute("""insert into papers(paper_id,title,school,city,grade,school_year,exam_type,quality_status)
      values(?,?,?,?,?,?,?,?)""",(paper,'Fixture paper','Fixture School','武汉','初中九年级','2025-2026','期中','reviewed'))
    db.execute("""insert into questions(question_id,paper_id,question_no,stem_text,ocr_status,verification_status)
      values(?,?,?,?,?,?)""",(question,paper,'T9','1+1=?','reviewed','pending'))
    db.execute("insert into source_assets(sha256,local_path,bytes,integrity_status) values(?,?,?,?)",
      (source_sha,'/private/fixture.pdf',10,'hash_verified'))
    db.execute("""insert into question_evidence(question_id,source_sha,source_regions,raw_crop_path,
      raw_stem_hint,extraction_method,evidence_pages,flags) values(?,?,?,?,?,?,?,?)""",
      (question,source_sha,'[]','/private/crop.pdf','1+1=?','fixture','[]','[]'))
    db.execute("""insert into question_revisions(revision_id,question_id,source_sha,payload_json,payload_sha,author)
      values(?,?,?,?,?,?)""",(revision,question,source_sha,payload_json,payload_sha,'fixture'))
    names=['boundary','stem','formula','figures','options','render']
    for reviewer in ['reviewer-A','reviewer-B']:
        for name in names:
            db.execute("""insert into revision_check_reviews(revision_id,check_name,payload_sha,reviewer,decision,evidence)
              values(?,?,?,?,?,?)""",(revision,name,payload_sha,reviewer,'pass','fixture evidence'))
    assert db.execute('select count(*) from verified_question_revisions where revision_id=?',(revision,)).fetchone()[0]==1
    db.execute("insert into revision_check_reviews(revision_id,check_name,payload_sha,reviewer,decision,evidence) values(?,?,?,?,?,?)",
      (revision,'formula',payload_sha,'reviewer-C','fail','failed independent review'))
    assert db.execute('select count(*) from verified_question_revisions where revision_id=?',(revision,)).fetchone()[0]==0
    db.execute("delete from revision_check_reviews where revision_id=? and reviewer='reviewer-C'",(revision,))
    assert db.execute('select count(*) from verified_question_revisions where revision_id=?',(revision,)).fetchone()[0]==1
    assert db.execute('select count(*) from key_question_publishable_revisions where revision_id=?',(revision,)).fetchone()[0]==0

    rights=('fixture-rights',paper,'written_permission','Fixture Rights Holder',
      'https://example.invalid/permission','b'*64,1,1,1,1,1,0,'CN',1,'署名：Fixture',
      '2026-01-01T00:00:00Z',None,None,'fixture-reviewer','fixture')
    db.execute("""insert into paper_content_rights(rights_id,paper_id,rights_basis,rights_holder,evidence_uri,
      evidence_sha256,questions_included,answers_solutions_included,figures_included,commercial_display,
      commercial_redistribution,derivative_adaptation,territory,attribution_required,attribution_text,
      effective_at,expires_at,revoked_at,recorded_by,notes)
      values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",rights)
    assert db.execute('select count(*) from key_question_publishable_revisions where revision_id=?',(revision,)).fetchone()[0]==1

    db.commit()
    db.execute("update paper_content_rights set commercial_redistribution=0 where rights_id='fixture-rights'")
    assert db.execute('select count(*) from key_question_publishable_revisions where revision_id=?',(revision,)).fetchone()[0]==0
    db.execute("update paper_content_rights set commercial_redistribution=1 where rights_id='fixture-rights'")
    db.commit()
    out=Path(td)/'out'
    result=mod.export(dbpath,out)
    assert result['questionCount']==1
    exported=json.loads((out/'key-question-catalog.json').read_text())
    assert exported['records'][0]['revision_id']==revision
    assert '/private/' not in json.dumps(exported)
    db.execute("update paper_content_rights set revoked_at='2026-12-01T00:00:00Z' where rights_id='fixture-rights'")
    assert db.execute('select count(*) from key_question_publishable_revisions where revision_id=?',(revision,)).fetchone()[0]==0
    db.execute("update paper_content_rights set revoked_at=NULL, expires_at='2026-01-02T00:00:00Z' where rights_id='fixture-rights'")
    assert db.execute('select count(*) from key_question_publishable_revisions where revision_id=?',(revision,)).fetchone()[0]==0
    db.close()
print('KEY_QUESTION_RIGHTS_GATE_PASS verified_checks=6 reviewers_per_check=2 explicit_license=required revocation=blocked expiry=blocked source_readonly=true')
