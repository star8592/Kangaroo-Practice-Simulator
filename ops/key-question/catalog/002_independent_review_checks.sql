-- Apply before 001_paper_content_rights.sql to the central catalog after backup.
-- Existing revision_checks is retained as a legacy audit table; new reviews use
-- revision_check_reviews with one independent decision per reviewer/check.
PRAGMA foreign_keys=ON;
BEGIN IMMEDIATE;

DROP VIEW IF EXISTS key_question_publishable_revisions;
DROP VIEW IF EXISTS verified_question_revisions;

CREATE TABLE IF NOT EXISTS revision_check_reviews (
  revision_id TEXT NOT NULL REFERENCES question_revisions(revision_id) ON DELETE RESTRICT,
  check_name TEXT NOT NULL CHECK(check_name IN ('boundary','stem','formula','figures','options','render')),
  payload_sha TEXT NOT NULL,
  reviewer TEXT NOT NULL CHECK(length(trim(reviewer))>0),
  decision TEXT NOT NULL CHECK(decision IN ('pass','fail')),
  evidence TEXT NOT NULL CHECK(length(trim(evidence))>0),
  checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(revision_id,check_name,reviewer)
);
CREATE INDEX IF NOT EXISTS idx_revision_check_reviews_payload
  ON revision_check_reviews(revision_id,payload_sha,decision);

INSERT OR IGNORE INTO revision_check_reviews
  (revision_id,check_name,payload_sha,reviewer,decision,evidence,checked_at)
SELECT revision_id,check_name,payload_sha,reviewer,decision,evidence,checked_at
FROM revision_checks;

CREATE VIEW verified_question_revisions AS
SELECT r.*
FROM question_revisions r
JOIN question_evidence e ON e.question_id=r.question_id AND e.source_sha=r.source_sha
JOIN source_assets a ON a.sha256=r.source_sha AND a.integrity_status='hash_verified'
WHERE json_valid(r.payload_json)
  AND json_type(r.payload_json,'$.stem_blocks')='array'
  AND json_array_length(r.payload_json,'$.stem_blocks')>0
  AND json_type(r.payload_json,'$.options')='array'
  AND json_type(r.payload_json,'$.figures')='array'
  AND NOT EXISTS (
    SELECT 1 FROM (
      SELECT 'boundary' AS check_name UNION ALL SELECT 'stem' UNION ALL
      SELECT 'formula' UNION ALL SELECT 'figures' UNION ALL
      SELECT 'options' UNION ALL SELECT 'render'
    ) required
    WHERE (SELECT count(DISTINCT v.reviewer)
      FROM revision_check_reviews v
      WHERE v.revision_id=r.revision_id AND v.check_name=required.check_name
        AND v.payload_sha=r.payload_sha AND v.decision='pass') < 2
  )
  AND NOT EXISTS (
    SELECT 1 FROM revision_check_reviews v
    WHERE v.revision_id=r.revision_id AND v.decision='fail'
  );

COMMIT;
