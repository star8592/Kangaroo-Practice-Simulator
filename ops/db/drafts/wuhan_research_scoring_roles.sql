-- Least-privilege groups plus distinct NOLOGIN runtime identities.
BEGIN;
REVOKE ALL ON SCHEMA exam_access_draft FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA exam_access_draft FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA exam_access_draft FROM PUBLIC;
GRANT USAGE ON SCHEMA exam_access_draft TO wuhan_scoring_ingress,wuhan_scoring_worker,wuhan_scoring_archive,wuhan_scoring_reader;
GRANT EXECUTE ON FUNCTION exam_access_draft.issue_research_ticket(text,bigint,text,bigint),
 exam_access_draft.claim_research_ticket(text,text,text,bigint),
 exam_access_draft.inspect_research_attempt_access(text,text,text),
 exam_access_draft.grant_scoring_consent(text,text,bigint),
 exam_access_draft.stage_research_scoring(text,text,text,text,bytea),
 exam_access_draft.revoke_scoring_consent(text,text)
 TO wuhan_scoring_ingress;
GRANT EXECUTE ON FUNCTION exam_access_draft.claim_research_scoring(),
 exam_access_draft.load_research_scoring(text,uuid),
 exam_access_draft.renew_scoring_lease(text,uuid),
 exam_access_draft.finish_research_scoring(text,uuid,boolean),
 exam_access_draft.cleanup_scoring_stage() TO wuhan_scoring_worker;
GRANT EXECUTE ON FUNCTION exam_access_draft.inspect_research_attempt_access(text,text,text),
 exam_access_draft.complete_research_scoring(text,text,uuid,text,jsonb) TO wuhan_scoring_archive;
GRANT EXECUTE ON FUNCTION exam_access_draft.read_research_report(text,text),
 exam_access_draft.read_research_scoring(text,text) TO wuhan_scoring_reader;
DO $$
DECLARE role_name text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY[
  'wuhan_scoring_ingress_runtime',
  'wuhan_scoring_worker_runtime',
  'wuhan_scoring_archive_runtime',
  'wuhan_scoring_reader_runtime'
 ] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
   EXECUTE format('CREATE ROLE %I NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION',role_name);
  END IF;
 END LOOP;
END $$;
GRANT wuhan_scoring_ingress TO wuhan_scoring_ingress_runtime;
GRANT wuhan_scoring_worker TO wuhan_scoring_worker_runtime;
GRANT wuhan_scoring_archive TO wuhan_scoring_archive_runtime;
GRANT wuhan_scoring_reader TO wuhan_scoring_reader_runtime;
GRANT USAGE ON SCHEMA exam_access_draft TO wuhan_scoring_ingress_runtime,wuhan_scoring_worker_runtime,wuhan_scoring_archive_runtime,wuhan_scoring_reader_runtime;
DO $$
BEGIN
 EXECUTE format('GRANT CONNECT ON DATABASE %I TO wuhan_scoring_ingress_runtime,wuhan_scoring_worker_runtime,wuhan_scoring_archive_runtime,wuhan_scoring_reader_runtime',current_database());
END $$;
COMMIT;
