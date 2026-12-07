# SRE review: ADR-0001 and REQ-001 to REQ-004 (branch `adr-0001-sdlc-practices`, commit `d5f0e0b`)

## Verdict: go, with conditions

The order is right: Release A makes existing claims true and puts data safety first, and rule 10 makes every guard prove itself. But as written, rule 3 does not yet restore the ability to roll back. The new Release gates sit on the rollback path. They judge `main` rather than the commit being released, and nothing can bypass them. Widening the fingerprint needs a hand-written migration in every project, which contradicts D2. The free-plan nightly dump and the hourly Health monitor can both fail silently until Release C, and Release C cannot reach the Health script because it is a seed file. Five blocking issues; each needs a design change plus a test, not a rethink.

## A. Blocking issues

1. **SRE-01: The new Release gates block rollback, and nothing can bypass them (§2 rules 3–4, §6; REQ-001 AC-4, AC-7).** The runbook's proper rollback is running Release on an older commit (`templates/docs/runbooks/release.md:26`). AC-7 makes Release fail while a Critical or High risk is open, and during a SEV1 the incident is often exactly that. AC-4 makes Release fail when the ledger is behind "the repo". But the release job checks out `main`, not the commit being released (`release.yml:134-138`), and migrations reach staging on merge and production only at Release (`core/process/sdlc.md:45`). So whenever `main` holds a migration that production lacks, a rollback is refused until that newer migration is applied to production, mid-incident. The ADR gives these gates no kill switch.
   **Condition:**
   - Release gets a `rollback` input, owner-only. It applies when the commit is an ancestor of the last release tag.
   - With that input, the risk gate is skipped and its skip recorded in the run summary and the tag notes.
   - The ledger check compares production with the migrations of the commit being released (`git show $SHA:db/migrations`), and fails only when production lacks one of that commit's migrations, never when production is ahead.
   - Test: `workflows.test` fixtures. Rolling back to the previous tag with an open High and an unapplied migration on `main` passes. The same inputs without `rollback` fail.

2. **SRE-02: The full fingerprint needs a database change in every project, which contradicts D2 (§13 D2; REQ-001 AC-4).** The fingerprint is computed by a function the project writes itself. `release-check.mjs:7-9` describes it ("a migration"). It isn't in the template: `001_foundation.sql` defines only `client_bucket` and `read_guard`. `release-check.mjs` is `sync` (`files.json`), so `--apply` upgrades the client before the database side exists. Then either every Release fails at `release-check.mjs:21`, or a lenient default keeps comparing functions only while the release notes claim full coverage. Either way, it's a hand step in a minor release.
   **Condition:** Do one of the following.
   - Ship the fingerprint v2 function as a numbered template migration offered by `--apply`. `release-check.mjs` accepts v1 and v2 answers and names which one it compared. Release fails if one database answers v2 and the other v1.
   - Or make Release A major, as D2(b) allows.

   Test: an upgrade fixture of a v2.4.0 project whose database answers v1. Release reports "functions only (v1)" and does not fail. A mixed v1/v2 pair fails.

3. **SRE-03: An expand/contract header doesn't stop a contract running too soon (§2 rule 3; REQ-001 AC-3).** AC-3 only requires a `-- contract:` header. Migrations reach production before the code is released (`sdlc.md:45`; `skills/apply-migration/SKILL.md:21`), and a header can be added to a drop of a column the live release still reads. Rollback is then broken by design, and the header passes the guard.
   **Condition:**
   - The header names a release (`-- contract: after vX.Y.Z`).
   - `release-check` refuses while production's last tag is older than that release, plus one release, so the previous release is still a valid rollback.
   - The migration and RLS guards apply only from a recorded migration number on, like the `adrTraceFrom` precedent (`skills/project-playbook/CHANGELOG.md`, Unreleased). Existing history isn't failed on upgrade.
   - Tests: a contract whose named release is not yet in production fails. A historical `create table` whose RLS is enabled in a later file passes below the threshold and fails above it.

4. **SRE-04: The free-plan nightly dump is unmonitored until Release C (§13 D3(b); REQ-001 AC-5).** For free-plan production, the dump is the only backup. AC-5 checks only a drill date in a document, which can be 92 days old. The dead-man's switch is REQ-003 AC-2, two releases later. A dump that stops on night 2 is found at the next drill, so the real recovery point is up to 92 days old, not the RPO the runbook will state.
   **Condition:**
   - In Release A, the dump job records its time.
   - The hourly Health check fails when the last dump is more than 26 hours old, so the existing issue path reports it.
   - The drill records the measured restore time against the RTO.
   - Test: `health` script test with a stale dump time, and a Health issue opened in a dry run.

5. **SRE-05: The only monitor can fail silently, and Release C can't fix existing projects (§10 order; REQ-003 AC-2).** `health.mjs` fetches with no timeout (`health.mjs:25,36,48`), while `core/process/fail-loud-and-observability.md:20` claims "Every wait has a hard limit". The job is killed at `timeout-minutes: 5` (`health.yml:204`). The step that opens the issue (`health.yml:228-241`) then never runs: no issue, only a failed run. That is a wrong claim, which rule 2 says to fix first. Also, `health.mjs` and `smoke.mjs` are `seed` (`files.json`; `core/process/playbook-versions.md:15`), so `--apply` never changes them. REQ-003 AC-2's fix would reach only new scaffolds.
   **Condition:**
   - Move into Release A: a per-fetch `AbortSignal.timeout` well under the job limit, and the issue step set to `if: always()`.
   - Either make `health.mjs` a sync file with a project hook, or list the hand edit in the changelog and make that release major.
   - Test: `workflows.test` asserts `if: always()` on the issue step. The health test sees a hanging server reported as a problem within the time budget.

## B. Should fix

1. **SRE-06: Date-based guards turn `main` red with no code change, and that stops staging.** The ADR adds dated guards: drill age, risk due dates, quarantine expiry, flags, identities and ADR review dates. Today an expired exception already fails the check (`tests/playbook.test.mjs:43`). `ci.yml:60-62` publishes to staging only after the check passes on `main`, and Release only releases a commit that staging has smoke-tested (`release.yml:79-81`). On day 93, a hotfix can't reach staging or production.
   **Condition:**
   - Warn 14 days before a date passes.
   - Fail dated guards in a scheduled job and in Release, not in the push-to-`main` check.
   - Or document one owner-only, expiring override.
   - Test: a fixture dated tomorrow warns, and one dated yesterday fails only in the scheduled job.

2. **SRE-07: The upgrade proof can't exercise the risk.** "Upgrade a project scaffolded from the release before" (§6; `AGENTS.md` release step 4) uses a fresh scaffold: one migration, no fingerprint function, no edited files, no exceptions. Build a v2.4.0 upgrade fixture with a dropped column in its history, RLS enabled in a later file, an edited sync workflow and an open High risk. The release PR runs `--apply` and the check on it.

3. **SRE-08: There's no runbook for rolling back a playbook release.** After `--apply`, `playbook-drift.mjs` has no downgrade. Re-applying an older adapter rewrites `.playbook/base` (`:118`), and leaves new files as "retired" (`:88`). Write it down:
   - `git revert` the single "Playbook vX.Y.Z" PR;
   - undo any database-side migration with a new migration;
   - re-add the previous `.skill` files.

   Say so in §6.

4. **SRE-09: The release plan has no time box.** §10 has no dates, and alerting, SLOs and the dead-man's switch wait behind B. Set an end date for each phase, and a rule that C's SEV-relevant items move ahead if B slips past it.

5. **SRE-10: Some new work has no limit.**
   - Changed-line mutation testing (REQ-002 AC-6) has no time budget. Cap it in minutes, and fail as "did not run" (`fail-loud-and-observability.md:11`), not as passed.
   - The restore drill has no time limit and no point at which to abort.

## C. Nice to have

1. **SRE-11:** Release A will also carry everything already under Unreleased: the `adr-review` skill and the new docs guard (`CHANGELOG.md:7-30`). Say so in the release PR, so the blast radius is visible.
2. **SRE-12:** REQ-002 AC-8 verifies provenance before installing. Keep the v2.4–v2.5 `.skill` files installable without provenance, or a rollback to them is blocked.
3. **SRE-13:** REQ-003 AC-6's 30-minute watch period should name its abort signal: the production smoke issue or the Health issue.

## D. What's good and should stay

- Release A first, with wrong claims fixed before new rules (§2 rule 2, §3 option C).
- Rule 10: every guard is fed a known-bad input and broken once on purpose.
- Owner-only Release with `concurrency: cancel-in-progress: false` (`release.yml:34-36`). Tagging after publish is `continue-on-error` (`:160-162`), so a tagging error never turns a live release into a "failed" one.
- A feature kill switch in settings that survives redeploys (`release.md:27`).
- A half-done upgrade fails the check through `pending` (`playbook-versions.md:37`). Three-way merges, never overwrites.
- Bounded limits already in the plan: quarantine of at most five tests, exceptions that expire, a 30-minute watch period, and a three-round limit for `adr-review`.

## E. Claims in the design that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| §6: "Rolling back a release means a project stays on the previous version" | That describes not upgrading. After `--apply`, there's no downgrade path | `playbook-drift.mjs:88,106-123` |
| §6: Release A "puts a way back in place" | The rollback runbook uses an `allow_older_data` input and a "data isn't older" check, which `release.yml` doesn't have. This is not among the wrong claims listed in §1 | `release.md:13,26,38`; `skills/release/SKILL.md:22,35`; `release.yml:15-27` |
| §13 D2: "no project must change anything by hand" | The fingerprint's database side is a migration each project writes | `release-check.mjs:7-9`; `001_foundation.sql` |
| REQ-003 AC-2: Health fetches time out, delivered by upgrade | `health.mjs` is a seed file, so an upgrade never changes it | `files.json` (`scripts/health.mjs`, `seed`) |
| Rule 3: a ledger "compared with the repo at Release" | Release reads the repo at `main`, not at the commit being released | `release.yml:134-146` |
