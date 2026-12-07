# ADR-0001 review, round 3 (final): resolution

**Resolver:** a separate session on the strongest model, neither author, reviewer nor earlier resolver (adr-review step 5), 2026-12-06.
**Input:** draft v3 (`draft-v3.md`, kept unchanged), `round2-resolution.md` and the five round-3 reports. **Output:** the ADR in place at `docs/adr/0001-sdlc-practices-from-five-role-review.md` (283 lines, unchanged in length), its §12 Reviews table filled, and REQ-001 revised. There is no round 4: the ADR goes to the owner.

## Summary

All five final verdicts are **go, with conditions**; no reviewer said no-go and none disagreed with an earlier resolution. 22 rows: 3 items carried open from round 2 (SEC-R2-01 blocking, SEC-R2-06, and the SEC-R2-03 build note), 11 new findings (2 blocking, 6 should fix, 3 nice to have), 5 verdict conditions that aren't finding IDs (SRE's three, security's on D7 and D9, the architect's on D7 to D9), and 3 optional items.

| Outcome | Count |
|---|---|
| Accepted | 19 |
| Rejected | 0 |
| Owner decision | 3 (D8: the SRE condition; D7 and D9: the security condition; D7 to D9: the architect condition) |

The three blocking security items (SEC-R2-01, SEC-R3-01, SEC-R3-02) are written into REQ-001 as criteria, as the security reviewer asked, not sent to the owner. SEC-R2-01, ARCH-R3-01 and DB-R3-02 overlap and are merged into one criterion, AC-25. Where a reviewer offered two fixes, the row says which was taken.

**Main changes:**
1. **Opt-ins can't fail open (AC-25):** an unknown top-level key fails; deleting `optIns` or `.playbook.json` against a base that had it fails; an exception naming an opt-in key expires within 90 days; the fingerprint opt-in is a ratcheted key, `optIns.schemaFingerprint`; projects check keys against a list in the synced `guard:opt-in` file.
2. **Release tags are trusted only on `production` (AC-26):** every guard that reads a `v*` tag ignores one whose commit isn't on `production`; new scaffolds get a tag ruleset.
3. **The required job runs the six never-`null` guards directly (AC-27)**, and `package.json` is a Node control file.
4. **The fingerprint file gets a home for its test and an owner for applying it (AC-28, AC-29).**
5. **Smaller fixes:** the drop-and-create exemption is limited to objects without data (AC-7); future-dated and placeholder register rows (AC-16); one named place for the dump time (AC-11, AC-13); W-10 guarded; re-tagging after a tagging failure (AC-22).

## Resolution table

Severity is the reviewer's. "Condition" is a numbered item of a reviewer's final verdict that isn't a finding ID.

| ID | Severity | Outcome | Where |
|---|---|---|---|
| **Security** | | | |
| SEC-R2-01 | Blocking | Accepted, merged with ARCH-R3-01 and DB-R3-02 | REQ-001 AC-25 (ADR rule 3): opt-in exceptions expire at most 90 days after the check runs; the ratchet fails when the base had `optIns` or `.playbook.json` and the head has none; an unknown top-level key fails. Fixtures: an opt-in exception expiring in 2999 fails; `optIns` deleted fails; `.playbook.json` deleted fails; `optins` fails |
| SEC-R3-01 | Blocking | Accepted (both halves of the reviewer's fix) | AC-26 (ADR guard-ID paragraph, rules 11 and 12, §4, §10, D8): a `refs/tags/v*` ruleset in the `new-project` checklist, only the bot bypassing, with a hand check that the agent's tag push is refused; every guard trusts a tag only if its commit is on `origin/production`. Fixture: a tag on a commit not on `production` is ignored, and the contract check, the ledger rollback and (under D8 (a)) the rollback input fail |
| SEC-R3-02 | Blocking | Accepted (both of the reviewer's options) | AC-27 (ADR rules 1 and 11): the synced CI workflow's required job runs the six never-`null` guards' test files directly, and `package.json` is a Node control file (AC-20). Fixture: `guard:workflows` fails if those guards aren't run directly |
| SEC-R2-06 | Should fix | Accepted | AC-16: a row whose Date is after the run fails. Fixture: a High accepted on 2099-01-01, expiring 2099-01-20, fails |
| SEC-R3-03 | Should fix | Accepted | AC-16: a row is a placeholder only if it is byte-identical to a row of the shipped template. Fixture: a High row containing `{{` that isn't a template row blocks |
| SEC-R2-03 (build note) | Note | Accepted | AC-14 (the offline guard fails a requirements file's `--index-url` or `--extra-index-url` to another host) and AC-15 (the age step ignores those lines and `pip.conf`). Fixtures in both |
| Security condition 5 | Condition | Owner decision | D7 and D9, which already state the trade-offs the reviewer names: D7 says SEC-03 closes only under (a); D9 (a)'s "Against" says existing projects' gates stay agent-writable until the owner acts |
| **Developer** | | | |
| DEV-R3-01 | Should fix | Accepted | AC-28: the file test becomes `guard:fingerprint-sql`, a playbook selftest step on a pinned Postgres service image, run when `check-scope.sh` says database files changed, reporting "did not run" (never a pass) without Postgres; AC-8 keeps the stub tests. The ADR lists the new playbook guard ID |
| DEV-R3-02 | Should fix | Accepted | AC-29 (ADR rule 5): the stack's apply-migration steps apply the file first when `migration_ledger` is absent or its `version` changed; `new-project`'s "add a schema-fingerprint migration" is replaced; the opt-in step reads "apply the file to both databases, point `health()` at it, then set `optIns.schemaFingerprint`". Tests: a pre-apply unit test, and `guard:wrong-claims` on the old text |
| DEV-R3-03 | Nice to have | Accepted | AC-25: with no base (a local check) the ratchet skips with a message and runs in CI only. Fixture: no base prints the skip |
| **SRE** | | | |
| SRE condition 1 (D8) | Condition | Owner decision | D8, with the reviewer's follow-up written in for either answer: under (a) AC-16 gets D8's fixtures (now five, with SEC-R3-01's) before the build PR merges; under (b) the release runbook's rollback section says to accept the finding first. Recommended (a) |
| SRE condition 2 (dump-time place) | Condition | Accepted | AC-11 and AC-13: the dump job writes the time to one place named once in the synced files and the runbook, and the Health step reads it there. Fixture: `guard:workflows` fails when the two name different places |
| SRE condition 3 (W-10) | Condition | Accepted | W-10 row and AC-3: settled in the build PR as before, and `guard:wrong-claims` fails while a runbook or skill names a Release input `release.yml` doesn't have |
| SRE-R3-01 | Nice to have | Accepted | AC-22: the release runbook says to have the bot tag the production commit after a tagging failure, before anything else is released (the tag ruleset of AC-26 lets only the bot tag), and the status report flags a `production` commit with no tag. Proof: review, as the reviewer said |
| SRE-R2-06 (optional) | Optional | Accepted | AC-7: under D3(b), the pre-apply mode refuses a contract when the recorded dump time is older than the apply session's start, with a unit test |
| **Database** | | | |
| DB-R3-01 | Should fix | Accepted | AC-7: the drop-and-create exemption covers only objects that hold no data (a function with the same signature, a view, a trigger, a policy), never with `cascade`. Fixture: `drop table t; create table t (id int)` fails without the header |
| DB-R3-02 | Should fix | Accepted, merged into AC-25 | AC-25, AC-8, the opt-in table and ADR rule 5: a boolean `optIns.schemaFingerprint`, set in new scaffolds and the opt-in step on existing projects; once true, `release-check` fails an old-shape pair; the ratchet covers it. Tests: the `schemaFingerprint: true` old-shape stub fails; true → false fails without an exception |
| DB nice to have (`alter view … security_invoker = false`) | Nice to have | Accepted | AC-10: flagged with its own fixture |
| **Architect** | | | |
| ARCH-R3-01 | Should fix | Accepted, merged into AC-25 | AC-25 (ADR rule 3): in a project the allowed top-level and `optIns` keys come from a list in the synced `guard:opt-in` file, kept equal to `project.schema.json` by a playbook test; `guard:opt-in` no longer skips when `.playbook.json` is absent. Fixtures: `"optins"` fails; deleting `.playbook.json` fails the ratchet |
| ARCH-R3-02 | Nice to have | Accepted | AC-1 (ADR rule 1): each playbook step prints its ID and `validate.py` checks the mapped step prints it. Fixture: renaming a step's printed ID fails and names it |
| Rule 6's case list (optional) | Optional | Accepted | ADR rule 6 now points to AC-10 instead of repeating its cases |
| Architect condition 2 | Condition | Owner decision | D7 to D9 decided before Status becomes Accepted |

### Carried owner decisions, accepted as such by their reviewers

Counted in earlier rounds, not above: SEC-01 and SEC-R2-08 (D9), SEC-03 (D7: closed only under (a)), SRE-01 and SRE-R2-07 (D8). SEC-R2-07 is closed whichever way D8 goes, now that "released before" uses only trusted tags (AC-26).

## Owner decisions as they stand

- **D7:** is the risk-register Release gate on for existing projects from the upgrade? (a) yes, with the lenient parser and the 30-day acceptance limit; (b) inert until `optIns.riskGate`. **Recommended (a):** under (b) SEC-03 reopens, since a project that never sets the key stays fail-open.
- **D8:** may a rollback pass the risk gate? (a) an owner-only `rollback` input for a previously released commit (tagged on `production`), Criticals still blocking, recorded, with five fixtures; (b) no bypass: accept the finding first, as the release runbook will say. **Recommended (a).**
- **D9:** how do the code-host controls reach existing projects? (a) new scaffolds now; existing projects warn and record the gap as a High *Accepted* for 30 days until the owner sets up the identity and rulesets; (b) required, 3.0.0; (c) defer to ADR-0002. **Recommended (a)**, knowing existing projects' gates stay agent-writable until the owner acts.

D1 to D3 stay answered as recommended; D4 to D6 belong to ADR-0002 to ADR-0004.

## Checks run

- The trace check (`trace_problems`) on `docs/adr` and `docs/requirements`, as Proposed and with the status set to Accepted: no problems either way.
- `./scripts/selftest.sh --quick`: passes.
- The ADR is 283 lines, as in draft v3; `draft-v3.md` and every report are unchanged.
- Read to settle findings: the cloudflare-supabase `release.yml` (tagging, `:147-180`), `ci.yml` (`:50-58`), `skills/new-project.md` (`:50-73`) and the top-level properties of `schemas/project.schema.json` (no `additionalProperties`).
