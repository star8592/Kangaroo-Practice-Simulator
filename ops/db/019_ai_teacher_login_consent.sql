BEGIN;
ALTER TABLE platform.ai_teacher_wechat_attempts
 ADD COLUMN consent_version text,
 ADD COLUMN consent_accepted_at timestamptz,
 ADD CONSTRAINT ai_teacher_attempt_consent_pair CHECK (
 (consent_version IS NULL AND consent_accepted_at IS NULL) OR
 (consent_version IS NOT NULL AND consent_accepted_at IS NOT NULL AND length(consent_version) BETWEEN 1 AND 64));
CREATE TABLE platform.ai_teacher_login_consent (
 account_id text NOT NULL CHECK(account_id ~ '^par_[a-f0-9]{18}$'),
 consent_version text NOT NULL CHECK(length(consent_version) BETWEEN 1 AND 64),
 accepted_at timestamptz NOT NULL,
 verified_at timestamptz NOT NULL DEFAULT now(),
 CHECK(accepted_at<=verified_at),
 PRIMARY KEY(account_id,consent_version)
);
GRANT SELECT,INSERT ON platform.ai_teacher_login_consent TO socthink_platform_app;
COMMIT;
