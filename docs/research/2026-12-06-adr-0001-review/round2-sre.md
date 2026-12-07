# SRE review, round 2: ADR-0001 draft v2 (branch `adr-0001-sdlc-practices`, commit `81fa934`)

## Verdict: go, with conditions

Most of round 1 is fixed in the design. The fingerprint is shipped, Health fails loud through the synced workflow, the ledger reads the released commit, and there's an upgrade fixture and a rollback runbook. Three blocking items are still open: SRE-01 waits on D8, SRE-03's timing check runs too late, and SRE-04's monitoring has gaps. The revision also adds two new blocking issues, both on the rollback path: the ledger refuses the rollback that rule 4 promises, and rule 12 puts dated guards on Release.

## Round-1 findings

| ID | Status | Note |
|---|---|---|
| SRE-01 | Still open | The ledger half is fixed (rule 5, ADR:103; AC-9). D8 has no decision yet (ADR:278). Dated guards now fail at Release too (rule 12, ADR:145), and D8 doesn't exempt them (see R2-03). **Closes when:** D8 is decided. If it's (a), the input is scoped as in R2-07, and AC-16 gets two fixtures: rollback plus an open High passes and is recorded; the same inputs without `rollback` fail. |
| SRE-02 | Closed | Rule 5 (ADR:99-102) and AC-8: the fingerprint ships as a sync file, an old-shape pair passes as "functions only", and a mixed pair fails with the instruction. |
| SRE-03 | Still open | The header names a release, and guards apply from the cutoff (ADR:91-95). But the timing check runs in `release-check` at Release (AC-7), and the contract reaches production earlier: apply-migration applies it when the owner says "I'm releasing", *before* Release runs (`core/process/sdlc.md:46`; `skills/apply-migration/SKILL.md:10,21`). If the contract is too early, live code is already broken, and Release can only refuse. **Closes when:** the same check runs before applying to production. That means a `release-check` pre-apply mode for each contract migration, which the stack's apply-migration steps run and stop on. **Test:** the pre-apply mode refuses when production's last tag is less than the named release + 1. |
| SRE-04 | Still open | Rule 7 and AC-13 add the dump time and the 26-hour issue, but leave two gaps. (1) The check is "on once the project records a dump" (AC-13; opt-in table, REQ-001:67), so a dump that has never succeeded stays silent forever. (2) `health.mjs` is a seed file (`files.json:95-97`), so an existing project only gets the check if it runs in the synced `health.yml`. Nothing says where it runs, or where the time is recorded. **Closes when:** the freshness check is a step in synced `health.yml`. When there's `productionData: true` and a D3(b) exception, a missing record counts as a problem. **Test:** a Health dry run with the exception and no record opens an issue. |
| SRE-05 | Closed | Variant accepted: the synced workflow gets `if: always()` and a step limit below the job's (ADR:113, AC-13). Today the check step is `continue-on-error` (`health.yml:38`), so a step timeout still reaches the issue step. See R2-08 for a small fix. |
| SRE-06 | Still open (not blocking) | New dated guards warn first (rule 12). But an exception's expiry still fails the push check (`tests/playbook.test.mjs:43`), and publishing to staging needs that check (`ci.yml:60-61`). The revision makes expiring exceptions the opt-out for rules 4–8 (ADR:109, 218-220), so day-93 outages become more likely. **Closes when:** the exception check warns from 14 days before expiry. That doesn't weaken the gate. **Test:** an exception expiring tomorrow warns. |
| SRE-07 | Closed | The fixture covers everything I asked for (rule 3, ADR:89; AC-5). |
| SRE-08 | Closed | Rule 13, §6 and AC-22. The database side is a separate gap: see R2-05. |
| SRE-09 | Still open (not blocking) | Only the ADRs are time-boxed (four weeks, ADR:231). Release A and phase 3 have no delivery date, so the dead-man's switch (REQ-003 P-2) can wait indefinitely. **Closes when:** each phase has a target date, or the status report flags phase 3 when it hasn't started N weeks after its ADR. |
| SRE-10 | Closed | The drill has a limit (ADR:111, AC-11). Mutation testing is carried to REQ-002 P-6. |
| SRE-11 | Closed | Rule 13, §9 and §10 phase 1. |
| SRE-12 | Closed | REQ-002 P-8. |
| SRE-13 | Closed | REQ-003 P-6. |
| SRE-E1 | Closed | §6 (ADR:189-190). |
| SRE-E2 | Closed | W-10 is tracked, with a decision required in the build PR. |
| SRE-E3 | Closed | Rule 5. |
| SRE-E4 | Closed | Through the synced workflow. Python Health goes to REQ-003 P-2. |
| SRE-E5 | Closed | `git ls-tree $SHA`. AC-9 adds a `guard:workflows` check that `release-check` gets the SHA. Today the job checks out `main` (`release.yml:134-138`). |

## New findings

### A. Blocking

1. **SRE-R2-01: The ledger refuses the rollback that rule 4 protects.** Rule 4 lets a contract run only once production is one release past the named release, "so the previous release is still a valid rollback" (ADR:93). Rule 5 then fails "ahead … a contract migration" (ADR:103; AC-9). So once a contract is applied, a rollback to the previous release fails, even though that release never read the dropped object.
   **Condition:** ahead-with-contract fails only when the target commit doesn't contain the release named in the header. That release's commit is the second parent of its tag (`release.yml:156,176`).
   **Test:** production's ledger holds `012 contract after v1.4.0`. A rollback to v1.5.0's commit passes, and a rollback to v1.3.0's commit fails.
2. **SRE-R2-03: Dated guards now gate Release, so they also gate rollback.** Rule 12 and AC-12 make the drill age, quarantine expiry and risk due dates fail "at Release" (ADR:145; REQ-001:29). D8 only covers the risk gate. So a drill that's 93 days old during a SEV1 refuses the rollback.
   **Condition:** at Release, dated guards only warn and record in the run summary when the commit was released before. Otherwise they fail.
   **Test:** a `guard:dated` fixture with a stale drill and a rollback passes and records the warning; the same fixture on a new commit fails.

### B. Should fix

3. **SRE-R2-04: "Fails in a scheduled job" names no job and no alert** (ADR:145). A failed scheduled run opens no issue, which is the silent failure that SRE-05 removed. Run dated guards in the synced Health workflow, or in a synced job with an `if: always()` issue step, asserted by `guard:workflows`.
4. **SRE-R2-05: Rolling back a playbook release can break Release.** The v2.4 `release-check` requires `schema.fingerprint` (`release-check.mjs:21,25`), but rule 13 leaves the v2 database side in place.
   - The v2 shape should keep the top-level `fingerprint` and `items`.
   - The runbook should say the database side stays, rather than "a restore" (ADR:146).
   - `guard:upgrade` should also revert and run the v2.4 `release-check` against a v2 stub.
5. **SRE-R2-06: Under D3(b), "the backup check" before a contract (ADR:94) may find a dump that's up to 24 hours old.** Take a fresh dump right before applying a contract, and record its time.
6. **SRE-R2-07: D8(a)'s "ancestor of the last release tag" doesn't mean "released before".**
   - A commit that staging tested but never released is also an ancestor (`release.yml:71,79-81`). D8's reasoning ("the commit was released before") doesn't hold for it.
   - Require the commit to be the second parent of a `v*` tag's commit.

### C. Nice to have

7. **SRE-R2-08:** After a timeout, `report.txt` may be empty (`health.yml:45,57-58`). Write "timed out after N minutes" into the issue body instead.
8. **SRE-R2-09:** A security patch that's younger than D1's age limit is refused by design (rule 8). Add the per-package exception to the release runbook as the hotfix path, with a fixture.
9. **SRE-R2-10:** Give `guard:upgrade` (one scaffold per stack, in every selftest) a time limit, so it fails as "did not run" rather than hanging.

**Counts:** 13 closed, 5 still open (3 blocking: SRE-01, SRE-03, SRE-04), 2 new blocking (R2-01, R2-03).
