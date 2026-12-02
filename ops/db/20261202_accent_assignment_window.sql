-- Additive, replay-safe classroom assignment dates.
-- Run through the authorized database-owner migration procedure, not the web app.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE accent.class_assignments ADD COLUMN IF NOT EXISTS starts_at timestamptz;
ALTER TABLE accent.word_assignments ADD COLUMN IF NOT EXISTS starts_at timestamptz;
DO $migration$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM pg_attribute
   WHERE attrelid='accent.assignment_invitation_links'::regclass
     AND attname='is_group_share' AND NOT attisdropped
 ) THEN
   ALTER TABLE accent.assignment_invitation_links
     ADD COLUMN is_group_share boolean NOT NULL DEFAULT false;
   -- Legacy group links were issued for seven days, direct-entry links for two hours.
   -- Classify only on first installation. Replays never reinterpret explicit flags.
   UPDATE accent.assignment_invitation_links
     SET is_group_share=true
     WHERE revoked_at IS NULL AND expires_at-created_at >= interval '6 days';
 END IF;
END
$migration$;
-- An earlier partial deployment or wrong column type must fail atomically,
-- rather than pass IF NOT EXISTS and leave an unusable application schema.
DO $verify$
BEGIN
 IF (
   SELECT count(*) FROM pg_attribute
   WHERE attrelid IN ('accent.class_assignments'::regclass,'accent.word_assignments'::regclass)
     AND attname='starts_at' AND NOT attisdropped AND atttypid='timestamptz'::regtype
 )<>2 OR NOT EXISTS(
   SELECT 1 FROM pg_attribute
   WHERE attrelid='accent.assignment_invitation_links'::regclass
     AND attname='is_group_share' AND NOT attisdropped
     AND atttypid='bool'::regtype AND attnotnull
 ) THEN
   RAISE EXCEPTION 'Assignment window schema mismatch; transaction aborted';
 END IF;
END
$verify$;
-- The canonical classroom invitation schema already enforces expires_at>created_at.
-- The seven-day upper bound in the original migration is on showcase_shares,
-- which is a separate guardian-consented recording-sharing feature.
-- Do not remove any existing checks, policies, grants, or privacy constraints.
COMMIT;
