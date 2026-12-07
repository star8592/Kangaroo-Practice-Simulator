BEGIN;
CREATE TABLE platform.ai_teacher_email_challenges (
 email_digest text PRIMARY KEY CHECK(email_digest ~ '^[a-f0-9]{64}$'),
 state_digest text UNIQUE NOT NULL CHECK(state_digest ~ '^[a-f0-9]{64}$'),
 challenge text NOT NULL CHECK(challenge ~ '^[A-Za-z0-9_-]{43}$'),
 code_mac text NOT NULL CHECK(code_mac ~ '^[a-f0-9]{64}$'),
 consent_version text NOT NULL,
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 consumed boolean NOT NULL DEFAULT false
);
CREATE TABLE platform.ai_teacher_email_send_limits (
 email_digest text PRIMARY KEY CHECK(email_digest ~ '^[a-f0-9]{64}$'),
 window_started_at timestamptz NOT NULL,
 last_sent_at timestamptz NOT NULL,
 sends integer NOT NULL CHECK(sends BETWEEN 1 AND 5)
);
CREATE INDEX ai_teacher_email_challenge_expiry ON platform.ai_teacher_email_challenges(expires_at);
CREATE INDEX ai_teacher_email_limits_expiry ON platform.ai_teacher_email_send_limits(window_started_at);
GRANT SELECT,INSERT,UPDATE,DELETE ON platform.ai_teacher_email_challenges,platform.ai_teacher_email_send_limits TO socthink_platform_app;
COMMIT;
