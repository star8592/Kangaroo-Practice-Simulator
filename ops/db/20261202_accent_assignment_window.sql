BEGIN;
ALTER TABLE accent.class_assignments ADD COLUMN IF NOT EXISTS starts_at timestamptz;
ALTER TABLE accent.word_assignments ADD COLUMN IF NOT EXISTS starts_at timestamptz;
ALTER TABLE accent.assignment_invitation_links ADD COLUMN IF NOT EXISTS is_group_share boolean NOT NULL DEFAULT false;
UPDATE accent.assignment_invitation_links SET is_group_share=true WHERE expires_at-created_at >= interval '6 days' AND NOT is_group_share;
-- Preserve the original lower bound; the previous seven-day upper bound prevented extensions.
DO $$
DECLARE c record;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='accent.assignment_invitation_links'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%7 days%'
 LOOP EXECUTE format('ALTER TABLE accent.assignment_invitation_links DROP CONSTRAINT %I',c.conname); END LOOP;
END $$;
ALTER TABLE accent.assignment_invitation_links DROP CONSTRAINT IF EXISTS assignment_invitation_positive_window;
ALTER TABLE accent.assignment_invitation_links ADD CONSTRAINT assignment_invitation_positive_window CHECK(expires_at>created_at);
COMMIT;
