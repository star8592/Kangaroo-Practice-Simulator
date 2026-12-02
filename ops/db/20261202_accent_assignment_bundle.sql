BEGIN;
-- A mixed assignment has one sentence task and one independently scored word task.
-- Preserve all existing scores, recordings and identifiers. No existing rows are rewritten.
ALTER TABLE accent.word_assignments ADD COLUMN IF NOT EXISTS sentence_assignment_id uuid;
ALTER TABLE accent.word_assignments ADD CONSTRAINT word_assignment_sentence_component_fk
 FOREIGN KEY(tenant_id,sentence_assignment_id) REFERENCES accent.class_assignments(tenant_id,id);
CREATE UNIQUE INDEX IF NOT EXISTS word_assignment_one_component_per_sentence
 ON accent.word_assignments(tenant_id,sentence_assignment_id) WHERE sentence_assignment_id IS NOT NULL;
COMMIT;
