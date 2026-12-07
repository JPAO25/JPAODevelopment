# Developer review, round 3 (final): ADR-0001 draft v3 and REQ-001

**Reviewer:** software developer, round 3. I did not write the ADR, any revision or an earlier report. **Read:** the ADR (draft v3), REQ-001 to REQ-004, `round1-developer.md`, `round2-developer.md` and `round2-resolution.md`. I also read `release-check.mjs`, `release.yml`, `files.json`, the risk-register template, `001_foundation.sql` and the stack's `apply-migration.md` and `new-project.md` (all in `adapters/stack/cloudflare-supabase/`), plus `git tag`.

## Verdict: go, with conditions

All eight round-2 findings are closed, including the two blocking ones. Draft v3 adds no blocking problem. Two should-fix gaps are left in REQ-001. Both are wording that the first build PR can fix, and neither needs an owner decision. D7 to D9 belong to the owner and don't depend on me.

## Round-2 findings

| ID | Status | Evidence |
|---|---|---|
| DEV-R2-01 (blocking) | Closed | Rule 5 and AC-8 name the path. `health()` returns `playbook_schema()` under `schema`, and the old shape passes as "functions only" and names the step. That matches how `release-check.mjs:16-22` reads `j.schema`. Keeping v2.4's top-level `fingerprint`/`items` means the previous `release-check` (`:24`) still works after a rollback. The ledger comes from the sync file, and an upsert without that file fails and names it (AC-9). The opt-in table, row 2, lists the step. |
| DEV-R2-02 (blocking) | Closed | Rule 3 and AC-5 cover it. The project runs its own drift script against the working tree's adapter, Check fetches the tag, and a missing tag fails the step. A test that deletes the tag breaks it once. `v2.4.0` exists (`git tag`), so the first run has a base. |
| DEV-R2-03 | Closed | Rule 10, AC-17 and W-1 ("new scaffolds and Python") all now say this. |
| DEV-R2-04 | Closed | Rule 9 and AC-16 make the parser lenient. The template's High row is **Fixed** (`templates/docs/security/risk-register.md:23`) and passes in `guard:upgrade`. |
| DEV-R2-05 | Closed | The opt-in table covers `guard:secrets` (with `.venv`) and the new `guard:workflows` assertions, which warn on a `pending` file. AC-5's fixture edits a line that Release A changes. |
| DEV-R2-06 | Closed | Rule 12 and AC-21 cover it: a stack with neither Health nor Release only warns, and its `guards` entry says so. |
| DEV-R2-07 | Closed | Playbook guards are listed in `index.json`. AC-1 has the `guard:budgets` fixture. |
| DEV-R2-08 | Closed | §9 now gives rules 4/6 and rule 5 separate exit-cost rows. |

I also checked the rollback anchor in rule 12 and D8. The tag goes on `commit-tree … -p origin/production -p "$SHA"` (`release.yml:156,176`), so the "second parent" of the tagged commit is the released commit, as the ADR says.

## New findings (from v3)

**DEV-R3-01 (should fix): AC-8's "runs twice cleanly on a local Postgres" has nowhere to run.**
- `guard:fingerprint` is a project guard. Rule 1 maps it to a `sync` test file, which runs inside the project's offline `check`.
- Neither the selftest nor any workflow has a Postgres. A grep for `postgres|psql|services:` finds nothing in `scripts/selftest.sh`, `.github/workflows/*.yml` or the stack's `ci.yml`.
- As written, the test either can't run or gets skipped silently.
- **Fix:** split AC-8's proof.
  - The `release-check` unit tests with stubs stay under the project's `guard:fingerprint`.
  - The test of the file itself becomes a playbook-side selftest step with its own ID, run only when `check-scope.sh` says the database files changed.
  - It needs a stated Postgres source (a pinned service image), and it must report "did not run" when no Postgres is available, never a pass.
- **Owner acceptable:** yes. It is a test-placement detail, not a design gap.

**DEV-R3-02 (should fix): nothing applies `db/schema-fingerprint.sql`.**
- Rule 5 says the file is "applied before any numbered migration". The apply-migration steps, though, apply only numbered migrations ("in number order, every missing one", `skills/apply-migration/SKILL.md:38`).
- The stack adapter's `apply-migration.md` doesn't mention the file. `new-project.md:73` still says to "add a schema-fingerprint migration".
- Because the file is `sync`, a later release can change it. `release-check` would then fail on `version` with no step that re-applies it.
- **Fix:** AC-8 should say three things:
  1. The stack's apply-migration steps apply the file first when it changed or `migration_ledger` is absent.
  2. `new-project.md:73` is replaced to match.
  3. The opt-in table's step reads "apply the file to both databases, then point `health()` at it".
- **Owner acceptable:** yes.

**DEV-R3-03 (nice to have):** `guard:opt-in`'s ratchet compares against "the pull request's base" (AC-6), but a local `npm run check` has no base. AC-6 should say the ratchet skips with a message when there is no base and runs in CI only, so a local check doesn't fail or pass by accident.

## Final verdict: go, with conditions

1. DEV-R3-01: AC-8's file test gets a named place to run, or reports "did not run". It must never pass silently.
2. DEV-R3-02: the apply-migration steps, `new-project.md` and the opt-in step say who applies `db/schema-fingerprint.sql`, and when.

I'd accept either condition reaching the owner as a decision rather than an edit. Neither is a no-go.

**Counts:** 8 round-2 findings checked: 8 closed, 0 still open, 0 disagree. New: 3 (0 blocking, 2 should fix, 1 nice to have).
