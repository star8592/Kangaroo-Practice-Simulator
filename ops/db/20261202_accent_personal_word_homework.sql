-- Optional audience restriction. Existing NULL rows remain class-wide.
BEGIN;
ALTER TABLE accent.word_assignments ADD COLUMN IF NOT EXISTS target_student_id uuid;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='accent.word_assignments'::regclass AND conname='word_assignment_target_member_fk') THEN
  ALTER TABLE accent.word_assignments ADD CONSTRAINT word_assignment_target_member_fk FOREIGN KEY(tenant_id,target_student_id) REFERENCES accent.memberships(tenant_id,account_id);
 END IF;
END $$;
-- The database also hides personal assignments if an older app version is
-- restored. The tenant policy remains in force; this is an additional restriction.
DROP POLICY IF EXISTS personal_word_audience ON accent.word_assignments;
CREATE POLICY personal_word_audience ON accent.word_assignments AS RESTRICTIVE FOR ALL
 USING (
  target_student_id IS NULL OR target_student_id=NULLIF(current_setting('app.account_id',true),'')::uuid
  OR EXISTS (SELECT 1 FROM accent.classes c WHERE c.tenant_id=word_assignments.tenant_id AND c.id=word_assignments.class_id AND c.lead_teacher_id=NULLIF(current_setting('app.account_id',true),'')::uuid)
 )
 WITH CHECK (
  target_student_id IS NULL OR EXISTS (SELECT 1 FROM accent.classes c WHERE c.tenant_id=word_assignments.tenant_id AND c.id=word_assignments.class_id AND c.lead_teacher_id=NULLIF(current_setting('app.account_id',true),'')::uuid)
 );
DO $policy$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['word_assignment_items','word_assignment_attempts','word_assignment_receipts'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS personal_word_audience ON accent.%I',tbl);
  EXECUTE format('CREATE POLICY personal_word_audience ON accent.%I AS RESTRICTIVE FOR ALL USING (EXISTS (SELECT 1 FROM accent.word_assignments w WHERE w.tenant_id=%I.tenant_id AND w.id=%I.assignment_id)) WITH CHECK (EXISTS (SELECT 1 FROM accent.word_assignments w WHERE w.tenant_id=%I.tenant_id AND w.id=%I.assignment_id))',tbl,tbl,tbl,tbl,tbl);
 END LOOP;
END $policy$;
COMMIT;
