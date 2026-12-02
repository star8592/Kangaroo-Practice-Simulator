-- Candidate: apply only in the dedicated platform authorization database.
BEGIN;
CREATE TABLE platform.ai_teacher_native_codes (
 code_digest text PRIMARY KEY CHECK (code_digest ~ '^[0-9a-f]{64}$'),
 challenge text NOT NULL CHECK (challenge ~ '^[A-Za-z0-9_-]{43}$'),
 state text NOT NULL CHECK (state ~ '^[A-Za-z0-9_-]{43}$'),
 account_id text NOT NULL CHECK (account_id ~ '^par_[a-f0-9]{18}$'),
 session_version integer NOT NULL CHECK (session_version >= 1),
 expires_at timestamptz NOT NULL
);
CREATE INDEX ai_teacher_native_codes_expiry ON platform.ai_teacher_native_codes(expires_at);
GRANT SELECT, INSERT, DELETE ON platform.ai_teacher_native_codes TO socthink_platform_app;
COMMIT;
