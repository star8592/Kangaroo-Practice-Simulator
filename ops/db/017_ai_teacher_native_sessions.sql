-- Candidate migration for product-only opaque native sessions.
BEGIN;
CREATE TABLE platform.ai_teacher_native_sessions (
 token_digest text PRIMARY KEY CHECK (token_digest ~ '^[0-9a-f]{64}$'),
 account_id text NOT NULL CHECK (account_id ~ '^par_[a-f0-9]{18}$'),
 session_version integer NOT NULL CHECK (session_version >= 1),
 expires_at timestamptz NOT NULL
);
CREATE INDEX ai_teacher_native_sessions_expiry ON platform.ai_teacher_native_sessions(expires_at);
GRANT SELECT, INSERT, DELETE ON platform.ai_teacher_native_sessions TO socthink_platform_app;
COMMIT;
