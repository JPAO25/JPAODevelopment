# ADR-0001 review, round 2: resolution

**Resolver:** a separate session on the strongest model, neither author, reviewer nor round-1 resolver (adr-review step 5), 2026-12-06.
**Input:** draft v2 (`draft-v2.md`, kept unchanged), `round1-resolution.md` and the five round-2 reports. **Output:** draft v3 in place at `docs/adr/0001-sdlc-practices-from-five-role-review.md`, and REQ-001 to REQ-004 revised to match. Round 3 is the last: anything its reviewers still dispute goes to the owner with both sides.

## Summary

51 rows: 11 round-1 findings a reviewer kept *Still open* (none was marked *Disagree*), and 40 new round-2 findings (12 blocking, 19 should fix, 9 nice to have). The SRE report has no SRE-R2-02. SEC-03 is closed by its reviewer only if D7 is (a); that is recorded in D7, not counted here.

| Outcome | Count |
|---|---|
| Accepted | 46 |
| Rejected | 0 |
| Owner decision | 5 (SRE-01, SEC-R2-07, SRE-R2-07 → D8; SEC-01, SEC-R2-08 → D9) |

Where a finding offered options, or was accepted with a different mechanism, the row says which, so the reviewer can contest it.

**Main changes:**
1. **Shorter ADR (ARCH B-3):** each rule in §2 states the decision, its invariant and its guard IDs; flagged-statement lists, fingerprint sections, cases and fixtures moved to REQ-001's criteria. The ADR went from 296 to 283 lines, and §2 from 2,261 to 1,947 words.
2. **Guard registries (ARCH-R2-01, SEC-R2-02, DEV-R2-07):** project guards in each stack's `adapter.json`, playbook guards in `index.json`, a new `schemas/adapter.schema.json`; a mapped file must contain a test named for the ID; `null` only from a fixed reason list, never for six security guards; rules 2, 13 and 14 now cite IDs or `review` (ARCH-07).
3. **Opt-ins can't fail open (ARCH-R2-02, SEC-R2-01):** keys move to `.playbook.json`'s schema-checked `optIns`; a misspelled key fails; lowering one fails without an expiring exception; the config, `.playbook.json`, registry settings and CODEOWNERS are control files; the ruleset requires code-owner review of the latest push (SEC-R2-04).
4. **Data path made whole (DB-01, DB-R2-01, DEV-R2-01, DB-03, DB-04, SRE-03, DB-R2-02):** the fingerprint reaches Release through `health()` (new scaffolds; the opt-in step on existing projects), is versioned and keeps v2.4's top-level fields; the sync file creates the ledger and is applied first; the contract-timing check runs in the PR and before applying to production; every drop and rename is flagged; views can't get around row-level security.
5. **Rollback through the gates (SRE-R2-01, SRE-R2-03, SEC-R2-07, SRE-R2-07):** the ledger passes a one-release rollback after a contract; dated guards only warn at Release for a commit released before; D8's option (a) is narrowed to previously released commits, with open Criticals still blocking.

## Resolution table

Severity is the reviewer's (for round-1 findings, the round-1 severity).

| ID | Severity | Outcome | Where / why |
|---|---|---|---|
| **Guard registry** | | | |
| ARCH-02 | Blocking (round 1) | Accepted (with ARCH-R2-01) | §2 guard-ID paragraph and rule 1; REQ-001 AC-1 |
| ARCH-R2-01 | Blocking | Accepted (with SEC-R2-02, DEV-R2-07) | Rule 1 and the guard-ID paragraph: two scopes (project guards in `adapter.json`, playbook guards in `index.json`); a new `schemas/adapter.schema.json`; the value is any `sync` file, test or workflow; the mapped file must contain a test or step named for the ID. REQ-001 AC-1 has all four of the reviewer's tests. `guard:health-fails-loud` stays its own ID, mapped to the workflows test file, which then must contain a test named for it |
| SEC-R2-02 | Blocking | Accepted (with ARCH-R2-01) | Rule 1: test named for the ID; `null` only with a reason from the guard's fixed list; `guard:secrets`, `guard:workflows`, `guard:opt-in`, `guard:control-files`, `guard:risk-register` and `guard:dependencies` never `null` (`guard:opt-in` added to the reviewer's five). On stacks without Release, `guard:risk-register` maps to the check-mode parser test (AC-16) |
| DEV-R2-07 | Nice to have | Accepted (with ARCH-R2-01) | Playbook-side registry in `index.json`; AC-1's `guard:budgets` fixture |
| ARCH-07 | Should fix (round 1) | Accepted | Rule 2 cites `guard:wrong-claims` (AC-3); rule 13 `guard:changelog`, `guard:upgrade` and `review`; rule 14 `review`. Every rule 1 to 15 now starts its *Enforced by* with IDs or `review` |
| ARCH C-1 | Nice to have | Accepted | Rule 1: the grammar goes in `core/validation.md`, "Writing a new guard test", not `decisions-and-reviews.md` |
| ARCH C-2 | Nice to have | Accepted | Rule 1 and AC-1: the grammar covers the section, table-column and inline forms |
| **Opt-in keys the agent can remove** | | | |
| ARCH-R2-02 | Blocking | Accepted (with SEC-R2-01) | Rule 3: opt-ins are `optIns` in `.playbook.json` (beside `exceptions`, which already live there and are schema-checked), `additionalProperties: false`; an unknown key fails; removal needs an expiring exception. REQ-001 AC-6 and the opt-in table. `playbook-drift.mjs` rewrites `.playbook.json` from the object it read (`playbook-drift.mjs:104`), so the key survives `--apply` |
| SEC-R2-01 | Blocking | Accepted, variant (with ARCH-R2-02) | Rule 3's ratchet (`guard:opt-in` against the PR's base: key removed, true → false, cutoff raised); rule 11 lists the config and `.playbook.json` as control files; the no-secrets job summary lists changed opt-in keys. Variant: the way to lower an opt-in is an expiring exception in the same PR (ARCH's form), not a separate PR, so the lowering is recorded where the exceptions guard already expires it. AC-6 has the three base-vs-head fixtures |
| SEC-01 | Blocking (round 1) | Owner decision (D9) | The two points the reviewer kept open are accepted for new scaffolds: the config, `.npmrc`/`pip.conf`, CODEOWNERS and `.playbook.json` are control files (rule 11, AC-20), and the ruleset requires code-owner review (SEC-R2-04). How it reaches existing projects stays D9, as the reviewer agreed |
| SEC-R2-04 | Blocking | Accepted | Rule 11 and AC-20: code-owner review, dismiss stale approvals, approval of the most recent push; the hand check adds the approve-then-push case (§10, §16) |
| SEC-R2-08 | Nice to have | Owner decision (D9) | D9 (a) now states the severity: High, *Accepted* for 30 days (baseline rule 24), so the gap resurfaces monthly without blocking the first Release; the Medium alternative and its cost are in the row |
| **Fingerprint and ledger** | | | |
| DB-01 | Blocking (round 1) | Accepted (with DB-R2-01, DEV-R2-01) | Rule 5; AC-8 |
| DB-R2-01 | Blocking | Accepted, the reviewer's second option | Rule 5: the sync file defines an internal `playbook_schema()`; `health()` returns it under `schema`. New scaffolds ship that; on existing projects it is an opt-in step in the opt-in table, and until it's taken `release-check` passes "functions only" and names the step. The first option (a token-checked RPC in the sync file) isn't taken: the token digest is project-specific (`release-check.mjs:9`, "compared by digest"), so a sync file can't check it without a hand step either |
| DEV-R2-01 | Blocking | Accepted (with DB-R2-01) | Same path as DB-R2-01. The ledger: the sync file creates it and is applied before any numbered migration; an upsert on a database without it fails, naming the file (AC-9). AC-8 has the old/mixed/version stubs |
| DB-04 | Blocking (round 1) | Accepted | (a) AC-9: behind is counted only at or above the cutoff read from `$SHA`'s `.playbook.json`, with a cutoff fixture; (b) rule 5 and AC-8: the sync file creates `migration_ledger` and runs first; (c) AC-8: the `ledger` section hashes `n` and `file` only |
| DB-R2-06 | Should fix | Accepted | Rule 5 and AC-8: `version` in the output; a mismatch fails with the instruction |
| DB-R2-03 | Should fix | Accepted | AC-8: a dedicated test of the sync file (revokes, row-level security on the ledger, runs twice) under `guard:fingerprint` |
| SRE-R2-05 | Should fix | Accepted | Rule 5 keeps v2.4's top-level `fingerprint` and `items`; rule 13 and AC-22: the database side stays on rollback; AC-5: `guard:upgrade` reverts and runs the previous `release-check` against a stub of the new side |
| DEV-R2-08 | Nice to have | Accepted | §9: rules 4/6 and 5 have separate exit-cost rows; rule 5's opt-out is not pointing `health()` at `playbook_schema()` |
| **Contract timing before production** | | | |
| SRE-03 | Blocking (round 1) | Accepted (with DB-R2-02) | Rule 4: the timing check also runs before a contract reaches production, as a `release-check` pre-apply mode run first by the apply-migration steps (AC-7) |
| DB-R2-02 | Blocking | Accepted (with SRE-03) | Rule 4 and AC-7: in the check of the PR that adds the migration (when tags are present), as the first production step of apply-migration, and at Release as a backstop; the fixture where the header names the current release fails |
| SRE-R2-06 | Should fix | Accepted | Rule 4 ("after a fresh backup") and AC-7: under D3(b) a fresh dump, its time recorded, right before a contract |
| DB-R2-07 | Nice to have | Accepted | AC-7: the expand `NNN` must exist in the named tag; AC-11: the drill decrypts with the offline key |
| DB-03 | Blocking (round 1) | Accepted | AC-7: every `drop` and `rename` flagged (the round-1 list's regression); a revoke on an object created in the same file is exempt, so `001_foundation.sql` passes; fixtures for `drop table`, `rename column`, and a new function with its revoke |
| DB-R2-04 | Should fix | Accepted | Rule 6 and AC-10: a view without `security_invoker`, and a materialized view without a same-file revoke from the public roles, fail |
| **Dump freshness failing open** | | | |
| SRE-04 | Blocking (round 1) | Accepted (with DB-R2-05) | Rule 7 and AC-13: the freshness check is a step of the synced Health workflow; with `productionData` and a D3(b) exception, no record is a problem |
| DB-R2-05 | Should fix | Accepted (with SRE-04) | Rule 7, AC-11 and AC-13: keyed to `productionData` and the exception, not to a first recorded dump; the time is recorded only after the upload is confirmed (object exists, size above 0) |
| SRE-R2-08 | Nice to have | Accepted | AC-13: after a timeout the issue says "timed out after N minutes" |
| **Upgrade step** | | | |
| DEV-R2-02 | Blocking | Accepted (with ARCH B-2) | Rule 3 and AC-5: the scaffolded project's own drift script runs `--apply` against the working tree's adapter; Check fetches the last release tag; a missing tag fails the step. AC-5 is broken once by deleting the tag |
| ARCH B-2 | Should fix | Accepted (with DEV-R2-02) | As DEV-R2-02, and rule 3's last bullet: the next major release turns accumulated opt-ins on by default, and the status report lists guards still off (AC-6) |
| SRE-R2-10 | Nice to have | Accepted | §6 and AC-5: a time limit, reported "did not run" |
| DEV-R2-05 | Should fix | Accepted | Opt-in table: `guard:secrets` is on from the upgrade and skips `.venv`; new `guard:workflows` assertions warn by name on a workflow drift leaves `pending`; AC-5's fixture edits a line Release A changes and states that result. Warning on a pending file doesn't weaken an existing gate: the assertions are new |
| ARCH B-1 | Should fix | Accepted | Rule 15 and AC-24: `guard:trace` runs in `--quick` too (the Python check needs no Node); a docs-only PR removing a §11 row fails Check |
| **Rollback through the gates** | | | |
| SRE-01 | Blocking (round 1) | Owner decision (D8) | D8 is narrowed with SEC-R2-07 and SRE-R2-07 and lists the four fixtures the reviewer asked for. The ledger half is closed (rule 5); dated guards are rule 12 (SRE-R2-03) |
| SEC-R2-07 | Should fix | Owner decision (D8) | D8 (a) now allows only a previously released commit and keeps blocking an open Critical |
| SRE-R2-07 | Should fix | Owner decision (D8) | D8 (a): "released before" means the second parent of a `v*` tag's commit (the tag is on the production merge, `release.yml:156,176`), not an ancestor |
| SRE-R2-01 | Blocking | Accepted | Rule 5 and AC-9: ahead with a contract fails only when the released commit doesn't contain the release the header names; the v1.5.0-passes / v1.3.0-fails fixture |
| SRE-R2-03 | Blocking | Accepted | Rule 12 and AC-21: at Release a dated guard only warns, in the run summary, for a commit released before; otherwise it fails. No input is needed, so this isn't part of D8. The risk gate itself stays D8 |
| SRE-R2-04 | Should fix | Accepted (with DEV-R2-06) | Rule 12 and AC-21: "the scheduled job" is a step of the synced Health workflow, whose issue step always runs; `guard:workflows` asserts it |
| DEV-R2-06 | Should fix | Accepted (with SRE-R2-04) | Rule 12 and AC-21: a stack with neither Health nor Release (python-service, agent-bot) only warns, and its `guards` entry says so |
| SRE-06 | Should fix (round 1) | Accepted | Rule 12 and AC-21: the existing exception-expiry check also warns from 14 days ahead; its failure after expiry is unchanged, so no gate is weakened |
| **Risk-register gate** | | | |
| DEV-R2-04 | Should fix | Accepted | Rule 9 and AC-16: fails closed only on an unreadable severity, or a Critical or High with an unreadable status or date; template placeholder rows and readable Medium/Low rows are ignored; the check's warning names each row; the v2.4.0 template register (`templates/docs/security/risk-register.md:23-24`, whose High row is *Fixed*) passes in `guard:upgrade` |
| SEC-R2-06 | Should fix | Accepted, variant | Rule 9 and AC-16: an *Accepted* High fails when its expiry is more than 30 days after its date. Variant: 30, not the 90 suggested, because baseline rule 24 already says a High acceptance lapses after 30 days (`risk-register.md:17`), and the register already has Date and Expires columns, so no new column is needed. 400-day fixture added. D7 (a) now says an over-long acceptance must be re-accepted |
| **Dependencies** | | | |
| SEC-R2-03 | Blocking | Accepted | Rule 8, AC-14, AC-15: every `resolved` host must be the fixed registry host; the age step reads the fixed registry and ignores project registry settings; it is a step of the required CI check job, so "Protect main" needs no new status (no hand step under D2); its opt-in is `dependencyGuard`. Fixtures for another host and an `.npmrc` override; `guard:workflows` asserts the step is in the required job |
| SRE-R2-09 | Nice to have | Accepted | Rule 8, AC-15 and AC-22: a too-young security patch goes through an expiring per-package exception, the release runbook's hotfix path, with a fixture |
| **Other** | | | |
| DEV-R2-03 | Should fix | Accepted | Rule 10 and AC-17: the Node CI half is dropped (Node rejects the flag in `NODE_OPTIONS`, as the reviewer measured on v22); W-1 says "made true for new scaffolds and Python" |
| SEC-R2-05 | Should fix | Accepted | §4: the gates row adds the project config, opt-ins and CODEOWNERS and says the required approval exists on existing projects only once the owner acts; the dependency row adds the registry's answers; a new row for D8's rollback input |
| ARCH B-3 | Should fix | Accepted | §2 rewritten as decisions and invariants with guard IDs; lists and fixtures live only in REQ-001 (for example the flagged-statement list is AC-7's alone). See the summary for the lengths |
| ARCH B-4 | Should fix | Accepted | REQ-002 (DEV-05, ARCH-05), REQ-003 and REQ-004 (ARCH-03) mark carried blocking findings **(blocking)** and say AC-2 isn't Met until their reviewer agrees or the owner decides; rule 15 says the later ADRs answer them |
| SRE-09 | Should fix (round 1) | Accepted | §10 phase 3: start within four weeks of its ADR's acceptance, and the status report flags one that hasn't |

## Owner decisions as they stand

- **D7** (unchanged question; refined): (a) the risk gate is on from the upgrade, with the lenient parser and the 30-day acceptance limit; (b) inert until `optIns.riskGate`. Recommended (a). SEC-03 closes only under (a).
- **D8** (narrowed): (a) an owner-only `rollback` input for a previously released commit only, Criticals still blocking, recorded; (b) no bypass, accept the finding first. Recommended (a) as narrowed.
- **D9** (refined): (a) Release A for new scaffolds, a warning and a 30-day *Accepted* High on existing projects until the owner sets up the identity and ruleset; (b) required, 3.0.0; (c) defer to ADR-0002. Recommended (a).

## Checks run

- The trace check (`trace_problems`) on `docs/adr` and `docs/requirements`, as Proposed and with the status set to Accepted: no problems either way.
- `./scripts/selftest.sh --quick`: passes.
- `draft-v2.md` is byte-identical to the ADR before this round's edits; `draft-v1.md` and every report are unchanged.
- Every practice BP-01 to BP-34 still has a home: Release A (ADR-0001 rules 1 to 14: BP-08, 13, 18, 19, 23, 24, 25, 28, and the code-host half of BP-07), REQ-002 (BP-01, 07, 09, 10, 11, 14, 20, 21), REQ-003 (BP-22, 26, 29, 30, 31, 32, 33), REQ-004 (BP-02, 03, 04, 05, 06, 12, 15, 16, 17, 27, 34).
- Read to settle findings: `release-check.mjs`, `release.yml` (tagging), `playbook-drift.mjs` (`.playbook.json`), `project.schema.json`, `playbook.test.mjs` (exceptions), the risk-register template, `check.yml`, `check-scope.sh`, `selftest.sh`, `new-project.md`, the apply-migration skill.
