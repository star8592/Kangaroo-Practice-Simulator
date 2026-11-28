# R96: production ingress split and runtime launch contract

## What changed
- Browser attempt creation and submission/revocation now use a dedicated scoring pool, never the billing pool.
- Report rendering reads only through a separate reader runtime connection and owner-scoped SECURITY DEFINER functions. It no longer calls the preview-only Rust commerce service on port 37872.
- Production enablement requires SOCTHINK_WUHAN_ASYNC_SCORING=1, the exact local socthink_wuhan_scoring_prod database, and separate ingress/reader runtime identities. Production cannot fall back to billing DB. Non-production tests require the isolated wuhan_stage_ci database and explicit preview flag.
- Database role migration restores scoped group grants and creates distinct NOLOGIN runtime identities for ingress, worker, archive, and reader. An operator must separately provision their LOGIN credentials after approval.
- Added hardened loopback-only archive/worker systemd units and a fail-closed installer. It starts only private background services, verifies DB roles, health and file permissions, and explicitly requires public ingress flag 0. It does not restart the main website or enable public submission.

## R96 verification
- TypeScript typecheck passed.
- scripts/test_wuhan_scoring_db.ts: exact production database gate, no billing fallback, isolated test role scoping passed.
- scripts/test_wuhan_scoring_stage.sh full isolated run: stage/AEAD/manifest/route identity/origin/idempotency/revocation passed; ingress runtime role confirmed; independent archive and worker roles completed real model flow; 18 report items, 8 choices, 1 synthetic speech, 9 empty clips, 64.225s with two concurrent workers competing for one queued job; exactly one completed and the other idled (no duplicate claim); 18 report items, 8 choices, 1 synthetic speech, 9 empty clips; stage deleted; R96 installer role matrix and R93 runtime lease/role/cleanup regressions passed; memory peak 9.3GB on Z890 with swap 0.
- This is an isolated PostgreSQL 18 database test. It does not establish production LOGIN roles, credentials, systemd services, or public browser ingress.

## Production blockers
- The production database currently has group roles but runtime LOGIN roles still need DBA provisioning. The role migration has not been applied to production because the privileged DB operation was blocked.
- Do not bypass that restriction. After approved role provisioning, deploy private archive and worker via ops/release/install_wuhan_scoring_runtime.sh. Keep public feature flag at 0 until synthetic production E2E and load acceptance pass.

## Production credential preparation (not executed)
1. Apply the R96 role migration and the separate archive lease-inspection grant to the existing dedicated scoring database with an authorized DBA session. The migration creates four NOLOGIN runtime identities and grants only their scoped group memberships.
2. Separately enable LOGIN for ingress_runtime, worker_runtime, archive_runtime and reader_runtime. Set each SCRAM password interactively with psql \password; do not put passwords in shell history, SQL files or logs.
3. Generate two distinct 32-byte hex keys for stage encryption and archive HMAC. Keep the existing RPC key separate. Store the keys, database URL files and environment files as root:root 0600.
4. Copy the .example files in ops/release, fill the exact local URLs and key paths, and leave SOCTHINK_WUHAN_ASYNC_SCORING=0.
5. After the R96 app release is deployed, run ops/release/install_wuhan_scoring_runtime.sh. It verifies the role privilege matrix, file modes, key separation, release checksums, local RPC tunnel and service health; it starts only private archive/worker services and does not restart the website.
6. Run a synthetic production end-to-end test and controlled concurrency test. Only after those pass should a separate release approval change the public feature flag to 1 and restart the main application.

## Production snapshot (read-only, 2026-11-29)
- PostgreSQL 18 scoring database exists; job, staged-audio and report tables each contain 0 rows.
- Existing group role for ingress has its scoped function grants. The four runtime LOGIN roles do not yet exist in production; no privileged migration or login change was performed in this round.
- Existing math site, accent service and cleanup timer are active. New archive and worker services are inactive; port 37873 has no listener.
- The existing billing database has no R96 scoring job/stage/archive tables. The new routes use only the dedicated scoring pool.
- R96 archive/worker artifacts are uploaded to the versioned release directory and checksum-verified, but the current symlink is not switched and no service has been started.

## R97 reliability refinement
The ingress, reader and worker PostgreSQL pools now register idle-client error handlers. node-postgres documents that idle clients can emit pool-level errors during backend outages/network partitions, and that an unhandled pool error can become an uncaught process error. The handler logs a generic component code only; no connection string, SQL parameters or user data are emitted. Pool sizing remains bounded (2 clients per API role and 2 for the worker).
Reference: https://node-postgres.com/apis/pool

## R98 deployment-package and rollback correction
The production installer now ships inside the versioned release package together with its systemd units, environment examples and helper scripts. It no longer assumes a separate repository checkout on the production host. The current-release symlink rollback preserves only a valid previous link; an absent or broken link is restored to absent, and a non-symlink path is rejected. This was tested for absent, broken, valid and non-symlink current paths. No production symlink was switched during this test.
