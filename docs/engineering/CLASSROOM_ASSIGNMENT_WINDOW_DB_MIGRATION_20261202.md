# Classroom assignment window database change

## Scope and responsibility

Production uses PostgreSQL 18, database accent_lab, schema accent. The classroom
web application connects as a non-owner, non-superuser role subject to RLS.
Keep this separation. SSH connectivity does not establish database-owner
authorization. The migration must be executed by the existing authorized DBA
or approved migration workflow; no changes to login policy, sudo privileges,
RLS, PostgreSQL authentication or application database credentials are required.

## Exact release inputs

- ops/db/20261202_accent_assignment_window.sql
- src/lib/classroom-assignment-schema.ts
- scripts/test_teacher_workspace_db_e2e.ts

The migration adds three columns: class_assignments.starts_at,
word_assignments.starts_at, assignment_invitation_links.is_group_share.
The existing due_at and expires_at columns remain authoritative deadlines.
It runs in one transaction, with bounded lock and statement timeouts. It
preserves the existing invitation and recording-sharing constraints, and
backfills legacy unrevoked long-duration links once. Previously revoked links
stay revoked. It never rewrites student attempts, receipts, scores, recordings,
class assignment identity or original link digests.

## Deployment

1. Confirm backup and restore readiness via the established database-owner
   procedure. Apply the exact reviewed SQL file as the authorized migration
   owner, with SQL errors treated as fatal. Do not execute it as the web role.
2. Confirm successful commit and the expected column types/permissions through
   the same authorized migration workflow. Record migration file SHA, result,
   time and executor in the existing deployment record. If the lock timeout
   or schema invariant fails, do not promote the application; resolve via DBA.
3. Deploy the reviewed backend with the existing SSH/immutable release
   mechanism. Its ordinary application-role health response must include
   assignment_window_schema=ready. Missing columns cause HTTP 503; no
   production data is read by this check.
4. Only then deploy the compatible AccentLab frontend. Verify an authorized
   teacher's own class with synthetic test content, date selection, original
   share extension and a student's submission. Do not modify real homework
   unless the correct assignment has been identified by the teacher.
5. On application regression, restore the previous runtime with the existing
   rollback procedure. Leave the additive columns intact; dropping them can
   destroy new scheduling information. Database restoration is a separately
   authorized incident operation, not a routine code rollback.

The old app remains compatible with added columns. The schema migration cannot
be inferred from a successful SELECT 1, GitHub CI, or SSH probe.
