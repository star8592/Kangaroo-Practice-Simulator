BEGIN;
ALTER TABLE accent.assignment_teacher_feedback ADD COLUMN IF NOT EXISTS audio_mime text;
ALTER TABLE accent.assignment_teacher_feedback ADD COLUMN IF NOT EXISTS audio_data bytea;
ALTER TABLE accent.assignment_teacher_feedback ADD COLUMN IF NOT EXISTS audio_expires_at timestamptz;
ALTER TABLE accent.assignment_teacher_feedback DROP CONSTRAINT IF EXISTS teacher_feedback_audio_shape;
ALTER TABLE accent.assignment_teacher_feedback ADD CONSTRAINT teacher_feedback_audio_shape CHECK (
 (audio_mime IS NULL AND audio_data IS NULL AND audio_expires_at IS NULL)
 OR (audio_mime IS NOT NULL AND audio_mime IN ('audio/mp4','audio/webm') AND audio_data IS NOT NULL AND octet_length(audio_data) BETWEEN 1024 AND 1048576 AND audio_expires_at IS NOT NULL)
);
COMMIT;
