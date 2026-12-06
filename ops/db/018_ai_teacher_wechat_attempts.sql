-- Native WeChat authorization attempts; no identity or provider code stored.
BEGIN;
CREATE TABLE platform.ai_teacher_wechat_attempts (
 state_digest text PRIMARY KEY CHECK (state_digest ~ '^[0-9a-f]{64}$'),
 challenge text NOT NULL CHECK (challenge ~ '^[A-Za-z0-9_-]{43}$'),
 expires_at timestamptz NOT NULL
);
CREATE INDEX ai_teacher_wechat_attempts_expiry ON platform.ai_teacher_wechat_attempts(expires_at);
GRANT SELECT, INSERT, DELETE ON platform.ai_teacher_wechat_attempts TO socthink_platform_app;
COMMIT;
