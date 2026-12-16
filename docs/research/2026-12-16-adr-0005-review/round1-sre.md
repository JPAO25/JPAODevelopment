# SRE review of ADR-0005 (round 1, `origin/main`, `4c149db`)

## Verdict — go, with conditions

Keep offline setup and separate readiness reporting. Three gaps could leave an owner waiting indefinitely, unable to recover a partial install or unable to merge. This review covers the design only.

## A. Blocking issues

1. **SRE-01 — Bound elapsed time as well as work.** ADR §6 and REQ-005 SEC-1–3 limit traversal and remote calls. A single stalled local check or many slow reads can still exhaust the run. Every wait needs a limit (`core/process/fail-loud-and-observability.md:19–21`).

   **Condition.** Specify per-operation and total execution deadlines in milliseconds alongside file, byte, call and retry caps. Use a fake clock and counters to stall a check and exhaust discovery and host budgets. Assert termination, an actionable incomplete result, no further writes and blocked readiness for missing required evidence.

2. **SRE-02 — Recover from the first write.** Reverting a PR (§6) cannot undo an offline installation in a blank directory (AC-1). A crash after a host accepts a write can prevent the report itself. Phase 6 comes after both writers (§10). See `core/process/fail-loud-and-observability.md:24` and `core/process/playbook-versions.md:43`.

   **Condition.** Require recovery in phases 2 and 5. Persist redacted intent and expected before and after hashes or settings before mutation. On restart compare actual state, stop on divergence and require approval for rollback. Kill the process after a local write and after a simulated host commit before acknowledgement. Demonstrate recovery without a PR, duplicate writes or loss of intervening edits.

3. **SRE-03 — Keep the required check available.** One green run (§2 rule 6, AC-10) can miss a path filter that leaves docs PRs waiting. Reverting the workflow before restoring its requirement can strand every subsequent PR. See `core/process/ci-standard.md:31–33` and `.github/workflows/check.yml:9–14,21–29`.

   **Condition.** Before enforcement prove the exact check reports on eligible PRs, including docs-only and draft-to-ready cases. On rollback restore and verify the authorized requirement change before removing its producer. Test a filtered trigger and concurrent policy edits. Both must halt unsafe changes and retain any still-required check.

## B. Should fix

None beyond the conditions.

## C. Nice to have

None.

## D. What should stay

Keep the approved diff, read-back, explicit pending evidence and restricted-host trial in checklist D.

## E. Claims checked

No discrepancy found in §1. The current workflow requires a stack and profile and ends with a live release (`workflows/new-project-initialization.json:6–9,80–89`). All three launchers require domain and bot before profile selection (`adapters/stack/*/scaffold.mjs:19–21,45`).
