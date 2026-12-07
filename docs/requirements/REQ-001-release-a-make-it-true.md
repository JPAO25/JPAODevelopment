# REQ-001: Release A (v2.5): every rule the playbook claims to enforce is enforced, upgrades stay hands-free, and data can be rolled back and restored

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v2.5
**From:** ADR-0001, from the five-role SDLC review of v2.4.0 (draft v2, after round 1)
**Depends on:** nothing. Releases B, C and D depend on this one.

## Why

The playbook should do what it says before it says more, and a project should be able to take a release without changing anything by hand (D2). This requirement carries ADR-0001's rules 1 to 13 and part of rule 15. Where the text lives: rules go in `core/` (tool-free, in new standard files where a context budget is tight); anything naming a tool goes in a stack, CI or AI adapter.

## Acceptance criteria

One practice per criterion. Each new guard has a known-bad and a known-good fixture and is broken once on purpose (ADR-0001 rule 14).

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | Each stack's `adapter.json` has a `guards` map (guard ID → test file, or `null` with a reason), in its schema; every "Enforced by" in `core/` and in seeded adapter templates starts with registered guard IDs or `review`; `validate.py` resolves each ID against every stack's map and checks the file is `sync` in that stack's `files.json` (rule 1) | `validate.py` fixtures: an unregistered ID fails; `(stack: cloudflare-supabase)` in a core file fails the tool-free check; removing `tests/baseline.test.mjs` from one `files.json` fails and names the core line | — |
| AC-2 | The secret guard (`guard:secrets`) ships in all three stacks, and baseline rule 13 cites it by ID (rule 1) | Each stack's guard test with a planted key | — |
| AC-3 | Every wrong claim W-1 to W-12 below is made true by a guard in this release or rewritten to `review` (rule 2) | Selftest grep for each claim's old text; review of the release PR | — |
| AC-4 | `core/` cites OWASP Top 10:2025 and ASVS 5.0; every category ID names its edition; the risk-register template's column header names the edition, and the changelog says existing registers keep 2021 IDs until retagged (rule 2, BP-23) | Validator grep for "Top 10 (2021)" and for "ASVS" without a version | — |
| AC-5 | The selftest's upgrade step, for each stack: scaffold from a worktree of the last release tag, add the upgrade fixture (a dropped column in the migration history, row-level security enabled in a later file, an edited sync workflow, an open High, an exception), run `--apply` from the working tree, run the check: it passes with no edit by hand (rule 3) | `guard:upgrade` in `scripts/selftest.sh`, broken once by removing a default | — |
| AC-6 | Every guard in the opt-in table below reads its opt-in and, when absent, skips and prints the key's name; new scaffolds turn all of them on; the docs guard accepts a page `.playbook.json` lists as `sync`; the changelog's "After upgrading" lists the opt-ins in order (rule 3) | Each guard's "absent key" test (`guard:opt-in`); the docs guard test with a new synced runbook not in the docs index | — |
| AC-7 | `guard:migration-contract`: from `migrationGuardsFrom`, a flagged statement (ADR-0001 rule 4's list) without `-- contract: <NNN> after v<release>` fails; the header is read from the raw text, dollar-quoted bodies are removed first, and a same-file drop-then-create is exempt unless a function's signature changes; the header's NNN must exist and be lower; `release-check` refuses a contract whose release isn't at least one release behind production's last tag; the core standard states expand/contract, that undoing a contract takes a restore, and the backup check before applying one (BP-24) | At least twelve fixture migrations, with `001_foundation.sql` passing and `drop function f(int); create function f(int, text)` failing without the header; a cutoff fixture (below passes, above fails); a `release-check` unit test | — |
| AC-8 | `db/schema-fingerprint.sql` ships as `sync` and idempotent, returning the sections `functions` (by `regprocedure`, grants via `coalesce`), `tables` (columns by name), `rls`, `grants`, `extensions` (names only) and `ledger`, over `public` only; `release-check` compares every section both databases report and names a difference, passes an old-shape pair with "functions only", and fails a mixed pair with the instruction to apply the file; `fn-fingerprint.mjs` and the baseline guard use the same file filter and function pattern (BP-25) | `release-check` unit tests with stubbed responses; the function run twice on a local Postgres in the build PR, counting a function with default grants | — |
| AC-9 | A playbook-owned `migration_ledger` table (row-level security on, revoked); each migration from `migrationGuardsFrom` on upserts its own row; `release-check` compares the ledger with the released commit's migrations (`git ls-tree $SHA`), failing when behind, passing when ahead with expand migrations only, failing when ahead with a contract migration, warning when there's no ledger (BP-25) | `guard:ledger` unit tests (behind, ahead-expand, ahead-contract, absent); `guard:migration-contract` fails a migration without its upsert; `guard:workflows` checks `release-check` gets the released SHA | — |
| AC-10 | `guard:rls`: from `migrationGuardsFrom`, a `create table` (including `… as`, `… partition of`, quoted or schema-qualified) without row-level security in the same file fails, as do `disable row level security`, `no force row level security` and a `create policy` not on the allowlist; baseline rule 3 cites `guard:rls` (BP-25) | Fixture per case | — |
| AC-11 | A tool-free backup-and-restore standard and a stack runbook: RPO, RTO, the free-plan RPO of up to 24 hours; under D3(b), a dump of schema, data and roles, encrypted on the runner to an offline key, to one named private store with a retention period, its password recorded as an identity, its exception row with an expiry; the drill restores into a throwaway database, passes the fingerprint and ledger check, records the measured restore time against the RTO, and stops at a stated time limit (BP-28) | `guard:workflows` fails a dump job that uploads an unencrypted file; `guard:docs` fails an exception without an expiry; review of the runbook | — |
| AC-12 | With `productionData: true`, `guard:drill-date` warns from 14 days before the drill is 92 days old and fails after, in the scheduled job and at Release; absent, it skips (BP-28) | Guard tests: absent, fresh, nearly due, stale | — |
| AC-13 | The dump job records its time and Health opens an issue when it's over 26 hours old (on once the project records a dump); the synced Health workflow's issue step runs `if: always()` under a step time limit below the job's; new scaffolds' Health script times out each fetch (BP-28; BP-30's fail-loud half) | `guard:workflows` asserts `if: always()` and the step limit; a Health test with a hanging server and one with a stale dump time, each reported as a problem | — |
| AC-14 | With `dependencyGuard`, the offline guard fails on a version range, a lockfile entry without an integrity hash (transitive included), a non-registry specifier, an unhashed Python install, or a direct dependency with no tech-stack row (the table is a new seed file; absent, skipped); `sbom.mjs` records a range as a range once opted in; synced workflows install only from a lockfile with scripts off (BP-18) | `guard:dependencies` fixture per bad specifier; `guard:sbom` test; `guard:workflows` fails an unlocked `install`, `npx` or `pip install` | — |
| AC-15 | A CI-only job reads the registry's publish time for every lockfile entry new against the base and fails when younger than D1 allows (14 days; 30 with install scripts), failing closed on a network error; the dependency bot's cooldown is CI-adapter text (BP-18) | `guard:dependency-age` test with stubbed registry answers: young, old, install-script, network error | — |
| AC-16 | `guard:risk-register` runs in Release's `pick` job (no secrets), reads `origin/main:docs/security/risk-register.md`, and blocks a Critical or High whose status isn't *Fixed*, *Fixed (verified)* or an unexpired *Accepted* (High only); a row it can't parse fails; in the check it only warns; the `pick` checkout sets `persist-credentials: false`; on upgraded projects and on rollback it behaves as D7 and D8 decide (BP-19) | Fixtures: a High set to *Verify*, a High accepted past expiry, a Critical set to *Accepted*, a malformed row, a released commit older than the row; `guard:workflows` on `release.yml` | — |
| AC-17 | Every test has a time limit and fails by name: Python through a synced runner `check.sh` calls; Node through new scaffolds' `check` and the synced CI workflow, with the one-line opt-in for an existing `check` (BP-13) | `guard:test-timeout`: a hanging fixture test fails by name in each stack | — |
| AC-18 | A quarantine list in the project config, each entry with an owner and an expiry, at most five; past expiry (rule 12's timing) or more than five fails; a security or workflow guard test can't be quarantined (BP-13) | `guard:quarantine` fixtures: six entries, an expired one, a quarantined security guard | — |
| AC-19 | The **independent-review** skill's diff-only prompt asks for invented imports or APIs, deleted or loosened tests, and new mocks, within its Level 2 budget (BP-08) | Review of the skill text; `guard:budgets` | — |
| AC-20 | Each stack lists its control files in `adapter.json`; new scaffolds' CODEOWNERS covers them on every profile; `guard:control-files` fails a listed path missing from CODEOWNERS once `controlFiles: true`, and warns until then; the `new-project` checklist covers the agent's own identity, a required approval the agent can't give or bypass, and no production, bot-key or publish secret in the agent's environment; a no-secrets CI job lists changed control files in the job summary (as D9 decides) | Guard test, broken once by deleting the risk-register line; check by hand: the agent's identity is refused a merge, dated in ADR-0001 §16 | — |
| AC-21 | A new dated guard warns in the check from 14 days before its date and fails after it only in the scheduled job and at Release; the existing exception-expiry failure is unchanged | `guard:dated`: a fixture dated tomorrow warns; one dated yesterday fails only in scheduled mode | — |
| AC-22 | The release PR lists what else `## Unreleased` carries (the adr-review work); `core/process/playbook-versions.md` gives the rollback of a playbook release (revert the "Playbook vX.Y.Z" PR, undo database changes with a restore or a new migration, re-add the previous `.skill` files) | Review of the release PR and the standard | — |
| AC-23 | Every Release A pull request passes `validate.py`'s context budgets unchanged; new practice text goes in new standard files listed in `index.json`; the release PR shows each skill's Level 1 and Level 2 before and after (rule 15) | `guard:budgets` | — |
| AC-24 | The selftest runs the ADR trace check on this repository's own `docs/` (rule 15) | `guard:trace` in `scripts/selftest.sh`, broken once by removing a row from ADR-0001 §11 | — |

## Wrong claims (rule 2)

| ID | Claim | Where | Fix in Release A |
|---|---|---|---|
| W-1 | Per-test timeouts enforced | `core/validation.md:62` | Made true: AC-17 |
| W-2 | A quarantine list enforced | `core/validation.md:57` | Made true: AC-18 |
| W-3 | The secret guard, cited as "`baseline.test.mjs` rule 4" | `core/security/security-baseline.md:42` | Made true in all stacks and cited by ID: AC-2 |
| W-4 | `security.test`, `site.test` and `security.test.mjs` | `core/security/security-baseline.md:19,34,35`; the seeded security ADR, `templates/docs/adr/0001-security-baseline.md:23,38-39` | Guard IDs that ship, or `review` |
| W-5 | "An open Critical or High blocks Release" | `core/security/security-baseline.md:62` | Made true: AC-16 |
| W-6 | A layer guard | `core/validation.md:26,40`; `core/engineering/coding-and-naming.md:30` | Said to run only where an architecture ADR names one; otherwise `review` until ADR-0004 |
| W-7 | The baseline guard fails on CDN files without integrity hashes | `core/security/supply-chain.md:18` | Made true, or `review`; the build PR says which |
| W-8 | Health keeps staging awake | `adapters/stack/cloudflare-supabase/runbooks/staging-environment.md:31-33` | Rewritten to what Health does |
| W-9 | OWASP Top 10 2021; ASVS without a version | `core/security/security-baseline.md:60,92` | AC-4 |
| W-10 | The rollback runbook's `allow_older_data` input and "data isn't older" check | `templates/docs/runbooks/release.md:13,26,38`; `skills/release/SKILL.md:22,35` | Shipped in `release.yml`, or removed from both texts; the build PR says which |
| W-11 | "Every wait has a hard limit" | `core/process/fail-loud-and-observability.md:20` | Made true for Health: AC-13 |
| W-12 | The fingerprint formula covers every public function | `templates/scripts/release-check.mjs:8` | Replaced: AC-8 |

## Opt-in table (rule 3)

| Guard | Reads | When absent (an upgraded project) | New scaffold |
|---|---|---|---|
| `guard:migration-contract`, `guard:rls`, the ledger upsert | `migrationGuardsFrom` | Skipped, names the key | `2` |
| `guard:fingerprint`, `guard:ledger` | What each database's `health()` reports | Old shape: passes, "functions only"; no ledger: warns | Full shape |
| `guard:drill-date` | `productionData` | Skipped | `true` when the stack has a database |
| `guard:dump-freshness` | A recorded dump time | Skipped | On under D3(b) |
| `guard:dependencies`, the SBOM range record | `dependencyGuard`; the tech-stack table | Skipped | On; table seeded |
| `guard:test-timeout` | The `check` script (Node); the synced runner (Python) | Node: warns with the one-line opt-in; Python: on (sync) | On |
| `guard:quarantine` | The quarantine list | No list: passes | Empty list |
| `guard:control-files` | `controlFiles` | Warns | On |
| `guard:risk-register` (Release) | The register | As D7 decides | On |
| The docs guard, synced pages | `.playbook.json` modes | Accepts a synced page not in the docs index | Listed |

## Security acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| SEC-1 | No new gate fails open: a file it can't parse, or a network error, fails it (risk register, dependency age) | The malformed-row and network-error fixtures in AC-15 and AC-16 | — |
| SEC-2 | ADR-0001 §4 lists the registry host, the dump's password and the offline key, and each new secret is in the identity record | Review of the release PR | — |

Each new guard is also checked by the security reviewer in its pull request's diff-only review.

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-0001, rules 1 to 13 and 15 |
| Pull requests | — |
| Tests | — |
