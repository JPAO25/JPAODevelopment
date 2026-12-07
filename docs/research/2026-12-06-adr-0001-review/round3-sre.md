# SRE review, round 3 (final): ADR-0001 draft v3 (branch `adr-0001-sdlc-practices`)

## Verdict: go, with conditions

Draft v3 closes every blocking SRE finding that was in the design's power to close. The rollback path now gets through the ledger (rule 5) and the dated guards (rule 12). The contract-timing check runs before production (rule 4). Dump freshness fails loud from the synced Health workflow (rule 7). Only SRE-01 is still open, and that's because it waits on the owner's answer to D8. I accept it going to the owner.

Sources read this session: the ADR (`docs/adr/0001-sdlc-practices-from-five-role-review.md`), REQ-001 to REQ-004, `round2-sre.md`, `round2-resolution.md`, and the cloudflare-supabase `release.yml`.

## Findings carried from rounds 1 and 2

| ID | Status | Evidence / note |
|---|---|---|
| SRE-01 | Still open: **owner decision (D8)**, accepted as such | The ledger half is done (rule 5, ADR:101), and so is the dated-guard half (rule 12, ADR:131). D8 (ADR:265) has been narrowed the way I asked: "released before" means the second parent of a tag, and an open Critical still blocks. It lists the four fixtures. Under (b) there is still a way back: accept the finding, then roll back. That's slower, but it isn't a no-go. I recommend (a). |
| SRE-03 | Closed | Rule 4 (ADR:92) and AC-7: the timing check runs in the PR, then as a `release-check` pre-apply mode that apply-migration runs first and stops on, and again at Release. The fixture where the header names the current release fails in pre-apply mode. |
| SRE-04 | Closed | Rule 7 (ADR:108) and AC-13: the check is a step of the synced Health workflow. With `productionData` and a D3(b) exception, a missing record opens an issue, and there's a dry-run fixture for it. One gap is left, and it doesn't block: nothing names *where* the dump time is recorded. The build PR should name it. |
| SRE-06 | Closed | Rule 12 (ADR:131) and AC-21: exception expiry warns from 14 days ahead, with an "expiring tomorrow" fixture. |
| SRE-09 | Closed | §10 phase 3 (ADR:219): each phase starts within four weeks of its ADR, and the status report flags one that hasn't started. This is in the plan only, with no AC. That's acceptable for the playbook's own schedule. |
| SRE-R2-01 | Closed | Rule 5 (ADR:101) and AC-9: ahead with a contract fails only when `$SHA` doesn't contain the named release. Fixture: rolling back to v1.5.0 passes, to v1.3.0 fails. The second-parent definition matches `release.yml:156,176`. |
| SRE-R2-03 | Closed | Rule 12 and AC-21: at Release, a stale drill on a released commit passes with a warning, and on a new commit it fails. No input is needed. |
| SRE-R2-04 | Closed | Rule 12 and AC-21: the check is a step of the synced Health workflow, and `guard:workflows` asserts it. |
| SRE-R2-05 | Closed | Rule 5 keeps the top-level `fingerprint`/`items` (ADR:98). Rule 13 and AC-22 say the database side stays. AC-5 reverts and runs the previous `release-check`. |
| SRE-R2-06 | Closed (in text) | Rule 4 and AC-7 take a fresh dump and record its time before a contract. It's enforced only by runbook review, though. It would be cheap for the pre-apply mode to refuse under D3(b) when the recorded dump is older than the apply session. That's optional. |
| SRE-R2-07 | Owner decision (D8), accepted | Option (a) now uses the second-parent definition and has an "unreleased ancestor fails" fixture. |
| SRE-R2-08 | Closed | AC-13: "timed out after N minutes". |
| SRE-R2-09 | Closed | Rule 8 and AC-15: the hotfix path is an expiring per-package exception, with a fixture. |
| SRE-R2-10 | Closed | AC-5: a time limit, reported as "did not run", never as a pass. |

## New findings

**SRE-R3-01 (nice to have): a release that never got its tag isn't "released before".** `release.yml` reports a tagging failure without failing the release: "Production is already out by now: a problem tagging is reported" (`release.yml:160`, tag at `:176`). Rules 5 and 12 and D8 (a) all key on "the second parent of a `v*` tag". So a commit that ran in production but whose tag push failed counts as new. A rollback to it would fail dated guards (and, under D8 (a), the risk gate). **Fix:** the release runbook says to re-tag after a tagging failure, before anything else is released, or the status report flags a production merge with no tag. **Test:** none needed beyond review. This is not blocking: rolling back to the release before it still works.

## Conditions for go

1. The owner decides D8. If it's (a), AC-16 gets D8's four fixtures before the build PR merges. If it's (b), the release runbook's rollback section says to accept the finding first.
2. The build PR for rule 7 names where the dump time is recorded, so that both the dump job and the Health step read and write the same place.
3. W-10 (the rollback runbook's `allow_older_data`, REQ-001:56) is settled in the build PR, as REQ-001 already requires. Until then, the rollback runbook describes an input that doesn't exist.

Nothing is a no-go.

**Counts:** 14 findings checked. 12 closed. 2 go to the owner as D8 (SRE-01, SRE-R2-07), and both are acceptable as owner decisions. 0 disagree. 1 new, not blocking (SRE-R3-01).
