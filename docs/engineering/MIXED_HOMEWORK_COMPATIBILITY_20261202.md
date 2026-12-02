# Mixed homework compatibility release

Mixed tasks deliberately share the same assignment UUID across the existing
sentence and class-wide vocabulary tables; pair detection also checks tenant,
class, teacher and absence of a personal student target. The ordinary
application role remains subject to all existing ACLs and RLS. No DDL or
production data migration is required.

The compatibility release defaults new mixed publication to disabled.
Teacher access advertises the real capability; the frontend hides only the
new mixed publication button. Existing mixed tasks, both scorers, aggregate
hand-in, report, history, date changes and reopening are always supported.
The runtime override SOCTHINK_MIXED_HOMEWORK_CREATE=0 suspends creation only;
an explicit 1 enables it. The default is changed in the ordinary activation
release after both compatible runtimes are deployed.

Release order:
1. Deploy compatible backend using the established immutable SSH publication.
2. Deploy compatible frontend; verify both production versions and ordinary
   classroom auth/health. Keep those exact releases as the mixed-compatible
   rollback baseline.
3. Enable mixed creation in a subsequent normal backend release; the frontend
   discovers capability from teacher access, not a hardcoded assumption.
4. Verify a teacher-owned test class with actual authorized teacher/student
   sessions. No real existing homework is modified by the verification.

After the first mixed assignment is created, the pre-compatibility releases
are not valid automatic rollback targets: they interpret each component as a
standalone assignment and cannot enforce aggregate submission. Roll back
only to a mixed-compatible runtime. A rollback to the compatibility baseline
stops new mixed creation but preserves all existing records and functionality.
Never delete a component or a receipt to force an older release to work.
No production rollout is claimed by isolated test success.

Evidence: isolated PostgreSQL 18, normal application role, actual locally
generated speech fixtures passed through the existing local scorer. Tested
atomic creation rollback, class authorization, directory deduplication,
separate score/report evidence, simultaneous three-request hand-in,
synchronized dates and closing, and existing-task submission/history after
the creation capability is disabled.
