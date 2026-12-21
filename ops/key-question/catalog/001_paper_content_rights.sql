-- Apply manually AFTER 002_independent_review_checks.sql, to the central catalog only after backup.
-- This migration adds an explicit commercial-rights gate. It grants NOTHING.
PRAGMA foreign_keys=ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS paper_content_rights (
  rights_id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL REFERENCES papers(paper_id) ON DELETE RESTRICT,
  rights_basis TEXT NOT NULL CHECK(rights_basis IN
    ('written_permission','open_license','public_domain','original_authorship','other_documented')),
  rights_holder TEXT NOT NULL CHECK(length(trim(rights_holder))>0),
  evidence_uri TEXT NOT NULL CHECK(length(trim(evidence_uri))>0),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  questions_included INTEGER NOT NULL CHECK(questions_included IN (0,1)),
  answers_solutions_included INTEGER NOT NULL CHECK(answers_solutions_included IN (0,1)),
  figures_included INTEGER NOT NULL CHECK(figures_included IN (0,1)),
  commercial_display INTEGER NOT NULL CHECK(commercial_display IN (0,1)),
  commercial_redistribution INTEGER NOT NULL CHECK(commercial_redistribution IN (0,1)),
  derivative_adaptation INTEGER NOT NULL CHECK(derivative_adaptation IN (0,1)),
  territory TEXT NOT NULL CHECK(length(trim(territory))>0),
  attribution_required INTEGER NOT NULL CHECK(attribution_required IN (0,1)),
  attribution_text TEXT,
  effective_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT,
  recorded_by TEXT NOT NULL CHECK(length(trim(recorded_by))>0),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  CHECK(expires_at IS NULL OR expires_at>effective_at),
  CHECK(attribution_required=0 OR length(trim(COALESCE(attribution_text,'')))>0)
);
CREATE INDEX IF NOT EXISTS idx_paper_content_rights_active
  ON paper_content_rights(paper_id,effective_at,expires_at,revoked_at);
CREATE VIEW IF NOT EXISTS key_question_publishable_revisions AS
SELECT v.revision_id,v.question_id,v.source_sha,v.payload_json,v.payload_sha,v.author,v.created_at,
       q.paper_id,p.title AS paper_title,p.school,p.city,p.grade,p.school_year,p.exam_type,
       p.exam_date,q.question_no,q.topic,q.question_type,r.rights_id,r.rights_basis,r.rights_holder,r.evidence_uri,
       r.evidence_sha256,r.territory,r.attribution_required,r.attribution_text
FROM verified_question_revisions v
JOIN questions q ON q.question_id=v.question_id
JOIN papers p ON p.paper_id=q.paper_id
JOIN paper_content_rights r ON r.paper_id=p.paper_id
WHERE r.questions_included=1
  AND r.answers_solutions_included=1
  AND r.figures_included=1
  AND r.commercial_display=1
  AND r.commercial_redistribution=1
  AND r.effective_at<=CURRENT_TIMESTAMP
  AND (r.expires_at IS NULL OR r.expires_at>CURRENT_TIMESTAMP)
  AND r.revoked_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM verified_question_revisions newer
    WHERE newer.question_id=v.question_id
      AND (newer.created_at>v.created_at OR
        (newer.created_at=v.created_at AND newer.revision_id>v.revision_id))
  );
COMMIT;
