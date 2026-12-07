# ADR-0001: Close the gaps the five-role SDLC review found: decide Release A now, and give Releases B to D their own ADRs

**Status:** Proposed. Round 1 resolved (draft v2); in re-review
**Date:** 2026-12-06
**Deciders:** the owner. Written with Claude.
**Builds on:** the five-role review of v2.4.0 (software developer, cybersecurity, SRE, software architect, cloud), its synthesis *SDLC Best Practices: Five-Role Review of the Playbook (v2.4.0)*, and the batched-release rule in `AGENTS.md`
**Serves:** the Definition of Success (`docs/definition-of-success.md`), items 1, 6 and 9; REQ-001 to REQ-004
**Amended by:** (none yet; dated rows in §15)
**Tracked in:** this pull request

## 1. Context

On 2026-12-06 five reviewers, each in its own session, assessed the playbook at v2.4.0 against current practice. They agreed on seven themes, and 34 practices (BP-01 to BP-34) came out of the synthesis. The reports are kept with the synthesis.

**What's true now:**
- **Strong and enforced:**
  - one check, run the same locally and in CI;
  - workflow hardening as tests;
  - an owner-only Release gated on a staging smoke test and on a staging-equals-production database fingerprint;
  - decision records that separate Implemented from Verified;
  - guards whose own tests check them.
- **Said to be enforced, but not** (the full list, with file and line, is REQ-001's "Wrong claims" table, W-1 to W-12):
  - per-test timeouts and the quarantine list (`core/validation.md:57,62`);
  - the secret guard, which ships in one of three stacks, and is cited by the wrong rule number (`core/security/security-baseline.md:42`);
  - `security.test` and `site.test`, which no stack ships, in `core/` and in the seeded security ADR;
  - "an open Critical or High blocks Release", which `release.yml` never checks;
  - the layer guard and the SRI check;
  - the "keep staging awake" claim;
  - the rollback runbook's `allow_older_data` input, which `release.yml` doesn't have;
  - "every wait has a hard limit", while the Health script's fetches have none and its issue step doesn't run when the job times out.
- **Missing practices that put data at risk:**
  - nothing makes a migration work with the code before it (expand/contract), yet rollback means releasing an older commit;
  - **no stack ships the schema fingerprint**: each project writes its own from a comment in `release-check.mjs:7-8`; that formula covers functions only and drops functions with default grants (`proacl` is NULL);
  - nothing records which migrations a database has applied;
  - there is no backup or restore runbook, and a free-plan production database gets no platform backups.
- **The upgrade path can't carry new guards by itself:** seed files (the Node `check` script, the project config, the risk register, the docs index, the Health script) never change on upgrade; `--apply` doesn't write new seed files; the docs guard fails on a page missing from the docs index; and the only proof of an upgrade is a hand step in the release pull request.
- **The agent era:**
  - the coding agent is governed by prose: no AI adapter ships a sandbox or permission config, and AI adapters have no way to ship files to a project;
  - the agent can write the files the new gates would read (the risk register, the quarantine list, a migration header), and "Protect main" requires no approval;
  - nothing catches invented or brand-new packages, deleted tests or weakened assertions;
  - the owner reviews every diff to the same depth.
- **Out of date:** the playbook cites OWASP Top 10 2021, ASVS without a version, and DORA's old measures.
- **Context budgets are nearly spent:** independent-review's Level 1 is 299 of 300 lines, adr-review's 295, validate-acceptance's 286; project-playbook's Level 2 is 189 of 200.

**What has to stay true:**
- the core and every `SKILL.md` stay tool-free;
- skills stand alone;
- one version for the family;
- work pull requests don't bump the version;
- an upgrade never makes a project change something by hand without a major version (D2);
- context budgets are not raised.

## 2. Decision

This ADR decides **Release A** in full. Releases B, C and D are named here, with their scope, and each is decided by its own ADR (rule 15).

**How the parts interact:**

```mermaid
flowchart LR
  review["Five-role review<br/>34 practices"] --> adr["ADR-0001<br/>rules 1-15"]
  adr --> a["Release A v2.5<br/>make it true, data safety"]
  a --> b["ADR-0002, Release B<br/>agent era"]
  a --> c["ADR-0003, Release C<br/>operate"]
  a --> d["ADR-0004, Release D<br/>architecture"]
  a -.-> proj["Projects upgrade<br/>--apply, then opt in"]
  b -.-> proj
  c -.-> proj
  d -.-> proj
```

**Guard IDs.** "Enforced by" below names guards by ID (`guard:<id>`). Each stack adapter's `adapter.json` maps an ID to its test file, or to `null` with a reason ("no database"). New IDs in Release A: `guard:enforced-by` (in `scripts/validate.py`), `guard:secrets`, `guard:upgrade` (a selftest step), `guard:opt-in`, `guard:migration-contract`, `guard:fingerprint`, `guard:ledger`, `guard:rls`, `guard:drill-date`, `guard:dump-freshness`, `guard:health-fails-loud`, `guard:dependencies`, `guard:dependency-age`, `guard:risk-register`, `guard:test-timeout`, `guard:quarantine`, `guard:control-files`, `guard:dated`, `guard:trace` (a selftest step), and the existing `guard:workflows`, `guard:docs`, `guard:sbom` and `guard:budgets`.

1. **Every "Enforced by" names a guard ID that ships, or says `review`** (BP-23's "enforced claims" half):
   - in `core/` and in every seeded adapter template, "Enforced by" starts with backticked guard IDs or `review`; prose may follow;
   - each stack's `adapter.json` has a `guards` map (ID → test file, or `null` with a reason), added to its schema;
   - a core rule that only some stacks carry out says so through those maps, never by naming a stack in `core/` (a stack name fails the tool-free check).

   *Enforced by* `guard:enforced-by`: `validate.py` resolves every ID against every stack's map, and checks that the file is in that stack's `files.json` as `sync`; and `guard:secrets` in all three stacks.
2. **Wrong and outdated claims are fixed before new rules are added**, from a closed list in REQ-001 (W-1 to W-12, each with file and line), which replaces the reference to the synthesis's table. Each claim is either made true by a guard in this release or rewritten to `review`. The move to OWASP Top 10:2025 and ASVS 5.0 (BP-23) states the edition wherever a category ID is used, because the 2025 edition renumbers the categories. *Enforced by* a selftest grep for each claim's old text, and `guard:enforced-by`.
3. **Upgrades stay hands-free: every new guard is inert until the project opts in** (D2, for this release and every later one):
   - a guard that a v2.4 project could fail reads an opt-in: a key in the project's config (`tests/playbook.config.mjs` or `tests/playbook_config.py`, the `adrTraceFrom` precedent) or a starting point (a migration or ADR number); when the key is absent it skips and prints the key's name;
   - new scaffolds turn every opt-in on;
   - REQ-001 keeps the table *guard | what it reads | behaviour when absent*, and the changelog's "After upgrading" lists the opt-ins in the order to take them;
   - what must change in a seed file ships as a sync file the seed file already runs (a sync workflow step, a sync runner script), never as an edit to the seed file;
   - the docs guard accepts a page that `.playbook.json` lists as `sync`, so a new synced runbook doesn't fail the first check after `--apply`;
   - a Release that fails closed on purpose (rule 9, per D7) is the one exception, and the changelog says so.

   *Enforced by* `guard:opt-in` (each guard's test has an "absent key" case) and `guard:upgrade`: a selftest step that, for each stack, scaffolds from a worktree of the last release tag, adds an upgrade fixture (a dropped column in its migration history, row-level security enabled in a later file, an edited sync workflow, an open High in the register, an exception), runs `--apply` from the working tree, and runs the check, which must pass with no edit by hand. It is broken once by removing a default.
4. **Migrations work with the code before them: expand, then contract** (BP-24):
   - a migration that may break the previous release carries `-- contract: <expand migration number> after v<release>`, read from the raw text;
   - flagged statements: a drop of a function or column, a function whose signature changes, `alter column … type`, `revoke` from the public roles, `set not null`, `add column … not null` without a default, `add constraint`, `truncate`, `cascade`, and DDL run through `execute`; dollar-quoted bodies are removed before matching, and a drop followed by a create of the same object in the same file is exempt unless a function's signature changes;
   - Release refuses a contract migration while production's last release tag is not at least one release past the release the header names, so the previous release is still a valid rollback;
   - undoing a contract migration takes a restore, not a new migration; the backup check comes before applying one;
   - the guard applies from `migrationGuardsFrom` on (absent: skipped; new scaffolds: `2`).

   *Enforced by* `guard:migration-contract` (at least twelve fixture migrations, `001_foundation.sql` among the passing ones) and `guard:ledger`'s contract check in `release-check`.
5. **Release proves the database matches, for the commit being released** (BP-25):
   - the playbook ships the schema fingerprint: `db/schema-fingerprint.sql`, `sync`, idempotent (`create or replace`), outside the numbered sequence, applied by the **apply-migration** steps;
   - it returns keyed sections: `functions` (keyed by `regprocedure`, grants with `coalesce(…, 'default')`), `tables` (columns by name), `rls` (row-level security on and forced, table grants, policy count), `grants`, `extensions` (names only) and `ledger`, over the `public` schema only;
   - a playbook-owned `migration_ledger` table (row-level security on, revoked from the public roles); each migration from `migrationGuardsFrom` on ends with an idempotent upsert of its own row;
   - `release-check` compares every section both databases report and fails on any difference, naming it; when both answer the old shape it passes and says "functions only"; when one answers the new shape and the other the old, it fails and says to apply `db/schema-fingerprint.sql` to production;
   - the ledger is compared with the migrations of the commit being released (`git ls-tree $SHA`), not `main`: behind fails; ahead passes unless a migration that commit lacks is a contract migration; no ledger warns.

   *Enforced by* `guard:fingerprint` and `guard:ledger` (`release-check` unit tests with stubbed responses: old shape, mixed shape, differing tables, ledger behind, ahead with expand only, ahead with contract), and `guard:migration-contract` checking the upsert line.
6. **Every table has row-level security and no policies** (baseline rule 3, made a guard): from `migrationGuardsFrom` on, a `create table` (including `… as` and `… partition of`, quoted or schema-qualified names) without row-level security enabled in the same file fails, as do `disable row level security`, `no force row level security` and any `create policy` not on the project's allowlist. Baseline rule 3's "Enforced by" becomes `guard:rls`. *Enforced by* `guard:rls`, with fixtures for each case.
7. **Data can be restored, and the backup and the monitor can't fail silently** (BP-28, and BP-30's fail-loud half):
   - a tool-free backup-and-restore standard (RPO, RTO, the honest free-plan RPO of up to 24 hours) and a stack runbook;
   - under D3(b), the nightly dump covers schema, data and roles, is encrypted on the runner to a key held offline, goes to one named private store with a retention period, and its database password is recorded as an identity; the exception row has an expiry;
   - the dump job records its time, and the hourly Health check opens an issue when the last dump is more than 26 hours old;
   - the restore drill restores into a throwaway database (never staging: baseline rule 32), passes the fingerprint and ledger check, records the measured restore time against the RTO, and has a time limit at which it stops and reports;
   - with `productionData: true`, the drill must be no more than 92 days old;
   - Health's issue step runs `if: always()` under a step time limit below the job's, through the synced workflow, so a hang opens an issue; new scaffolds' Health script also times out each fetch.

   *Enforced by* `guard:drill-date`, `guard:dump-freshness`, `guard:health-fails-loud` (in `guard:workflows`: `if: always()`, the step limit, and no unencrypted dump upload) and `guard:docs` (an exception without an expiry fails).
8. **Dependencies are exact, locked and old enough** (BP-18, D1):
   - **offline, in the check** (opt-in `dependencyGuard`): exact versions; a lockfile with integrity hashes covering every entry, transitive ones included; no non-registry specifiers (`git+`, `http:`, `file:`, aliases); hashed installs on the Python stack; a row in the project's tech-stack table for each direct dependency (the table becomes a seed file; absent: skipped); the SBOM records a range as a range once the project opts in;
   - **in CI only**: a job reads the publish time from the registry for every lockfile entry new against the base, fails when it is younger than D1 allows (14 days; 30 with install scripts), and fails closed on a network error;
   - synced workflows install only from a lockfile, with scripts off; the browser installs in the smoke and release workflows get a lockfile;
   - the dependency bot's cooldown is CI-adapter text, not core.

   *Enforced by* `guard:dependencies`, `guard:sbom`, `guard:dependency-age` and `guard:workflows` (an unlocked `install`, `npx` or `pip install` fails).
9. **The risk register gates Release, and the gate fails closed** (BP-19):
   - it runs in Release's `pick` job, which holds no secrets, and reads `origin/main:docs/security/risk-register.md`, so a finding recorded after the released commit still counts;
   - it blocks any Critical or High whose status isn't *Fixed*, *Fixed (verified)*, or *Accepted* (High only) with an unexpired acceptance; *Verify* and *Mitigated* are open;
   - it parses the existing table format as it stands; a row it can't parse fails the gate, never passes it;
   - in the check (every pull request) the same parser only warns;
   - the `pick` job's checkout sets `persist-credentials: false`;
   - on existing projects it is on from the upgrade (D7), and a rollback may pass it only as D8 decides.

   *Enforced by* `guard:risk-register` (fixtures: a High set to *Verify*, a High accepted past its expiry, a Critical set to *Accepted*, a malformed row, a released commit older than the row) and `guard:workflows` on `release.yml`.
10. **Tests tell the truth, and review looks for agent mistakes** (BP-13, BP-08):
    - every test has a time limit and fails by name: Python through a synced runner that `check.sh` (sync) calls; Node through new scaffolds' `check` and the synced CI workflow, with the one-line opt-in for existing `check` scripts;
    - a quarantine list in the project config: an owner and an expiry per test, at most five; security and workflow guard tests can't be quarantined;
    - the diff-only prompt asks for invented imports or APIs, deleted or loosened tests, and new mocks.

    *Enforced by* `guard:test-timeout` (a hanging fixture test fails by name), `guard:quarantine`, and `review` of the **independent-review** skill text.
11. **The agent can't approve its own gates** (the code-host half of BP-07, as D9 decides):
    - each stack lists its **control files** in `adapter.json`: guards and tests, the workflows, the risk register, the quarantine list, the tech-stack table, the migrations, the fingerprint file, and drill records;
    - new scaffolds' CODEOWNERS covers them on every profile;
    - the `new-project` checklist: the agent works under its own identity, never the owner's; "Protect main" requires one approval that identity can't give or bypass; the agent's environment holds no production, bot-key or publish secret;
    - a no-secrets CI job lists the control files a pull request changes in the job summary.

    *Enforced by* `guard:control-files` (a listed path missing from CODEOWNERS fails once opted in, and warns until then), and a check by hand: the agent's identity tries to merge a green pull request and is refused, dated in §16.
12. **Dated guards warn first and don't stop staging:** a new dated guard (drill age, quarantine expiry, risk due dates) warns in the check from 14 days before its date, and fails after it only in a scheduled job and at Release, so a passed date never blocks a fix from reaching staging. The existing exception-expiry failure is unchanged. *Enforced by* `guard:dated` (a fixture dated tomorrow warns; one dated yesterday fails only in scheduled mode).
13. **Each group ships as one batched release, and can be rolled back:** work pull requests add lines under `## Unreleased`; one release pull request bumps the version, says what else `## Unreleased` carries (Release A also ships the adr-review work), and passes `guard:upgrade`. A playbook release is rolled back in a project by reverting its one "Playbook vX.Y.Z" pull request, undoing any database change with a restore or a new migration, and re-adding the previous `.skill` files; `core/process/playbook-versions.md` says so. *Enforced by* the selftest's changelog-order check, `guard:upgrade`, and `AGENTS.md`, "Releasing a playbook version".
14. **Every new guard proves itself:** it ships with a known-bad and a known-good input, and is broken once on purpose before merging. *Enforced by* `core/validation.md`, "Writing a new guard test" (the inputs) and "Mutate once" (breaking it), and the diff-only review of each pull request.
15. **Releases B, C and D are each decided by their own ADR, and none raises a context budget:**
    - ADR-0002 (Release B, agent era), ADR-0003 (Release C, operate) and ADR-0004 (Release D, architecture) are written when their release starts, each depending on Release A only, and accepted before their first build pull request;
    - each covers the practices and the carried findings that REQ-002, REQ-003 and REQ-004 list, gives every rule a guard ID or `review`, keeps rule 3's opt-in rule, and states each rule's exit cost;
    - new practice text goes in new standard files listed in `index.json` and loaded only by the skills that need them; an existing standard changes only by replacing lines;
    - the selftest runs the trace check on this repository's own `docs/`.

    *Enforced by* `guard:budgets` (`validate.py`'s context budgets, unchanged), `guard:trace`, and `guard:docs`.

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Ship all 34 practices in one major release** | Rejected: too big to review, and one stuck item would hold back the data-safety fixes |
| **B: One release per practice** | Rejected: it's the per-PR release cadence the owner retired on 2026-12-06 |
| **C: Four batched releases, all decided in this ADR** | Rejected in round 1: rules for B to D were task lists, not decisions, and their open questions (D4 to D6) would have blocked Release A from starting |
| **C2: Decide Release A here; B, C and D each by its own ADR, depending on A only (chosen)** | Release A fixes what the playbook already promises and puts data safety first; later releases are decided when they start, with this ADR's findings carried in their requirements |
| **D: New skills for each gap** | Rejected for now: the owner asked for SOPs and practices, not more skills. Most gaps are a rule plus a guard in an existing standard |

## 4. Security (against the baseline)

Release A closes the P0 gaps that need no agent tooling: dependency intake (rule 8), the risk register at Release (rule 9), row-level security and the full fingerprint (rules 5 and 6), and the code-host half of the agent's permissions (rule 11). The agent sandbox config waits for ADR-0002; until then rule 11 is what stops the agent approving its own gates. Release A adds one host (the package registry, read by the CI-only age job) and, on free-plan projects under D3(b), one secret (the database password for the dump) and one key held offline. The agent-era threats are the OWASP Agentic Top 10's ASI01 (goal hijack), ASI02 (tool misuse), ASI03 (identity and privilege abuse) and ASI04 (agentic supply chain).

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| Production database | A migration | Repo → live database | A destructive or unguarded change; no way back | Rules 4–6: `guard:migration-contract`, `guard:rls`, `guard:ledger` at Release |
| The dependency tree | An agent adding a package | Registry → repo | An invented, brand-new or compromised package, or a non-registry specifier | Rule 8: `guard:dependencies`, `guard:dependency-age` (fails closed), `guard:workflows` |
| The gates themselves (guards, register, quarantine list, workflows) | A pull request the agent writes | Agent session → `main` | The agent lowers a severity, quarantines a guard or edits a guard and its fixture | Rule 11: `guard:control-files`, the required approval; rule 9's statuses; rule 10's unquarantinable guards |
| `main` and production | The coding agent's identity | Agent session → code host and cloud | Merging, pushing or writing to production without the owner | Rule 11: own identity, required approval, no production secrets (hand check in §16); the sandbox config in ADR-0002 |
| The bot App's private key, health and staging tokens | A workflow | Workflow → secrets | Theft through a job that runs PR or registry code | Rule 9 gate in the no-secrets `pick` job; rule 8's locked installs before the Access secrets; `guard:workflows` |
| The production dump | The nightly dump job | Database → off-platform store | Personal data read from an artifact or store | Rule 7: encrypted on the runner, one private store, retention; `guard:health-fails-loud` fails an unencrypted upload |
| The agent's own goal | Untrusted content: issues, fetched pages, package READMEs, a diff aimed at the reviewer | Outside text → agent session | Goal hijack (ASI01) | Rule 10's diff-only checks; rule 11's required approval; the full control in ADR-0002 |
| The `.skill` files | A playbook release | Release → each owner's agent | A tampered skill bundle | ADR-0002: a read-only build, attested digests, a documented verify step (test named there) |

## 5. Privacy

Under D3(b) a free-plan project copies its production data, personal data included, to a new place: one named private store, encrypted before it leaves the runner, with a retention period recorded under baseline rule 30. A restore drill restores into a throwaway database, never staging. Nothing else changes what a project collects. The identity inventory (ADR-0003) lists accounts and machine identities, never secrets.

## 6. Reliability

Release A puts a way back in place before anything else: expand/contract, the full fingerprint, the ledger read at the released commit, restores, and a monitor that can't fail silently.
- **Upgrading:** `guard:upgrade` upgrades a project scaffolded from the last release, with a realistic history, in every selftest run.
- **A project that doesn't upgrade** stays on its version: `playbook-drift.mjs` applies nothing until the owner runs `--apply`.
- **Rolling back an upgrade** (there is no downgrade in the drift tool): revert the one "Playbook vX.Y.Z" pull request, undo any database change with a restore or a new migration, and re-add the previous `.skill` files (rule 13).
- **Rolling back production** releases an earlier commit; the ledger check compares that commit's migrations, never `main`'s (rule 5), and D8 decides how the risk gate treats a rollback.
- **Dated guards** never stop a fix reaching staging (rule 12).

## 7. Accessibility

No change.

## 8. Measures

- Release A closes the practices it lists: REQ-001's criteria pass.
- After Release A, `guard:enforced-by` reports zero references to guards that don't ship.
- After Release A, `guard:upgrade` passes on every stack with zero edits by hand.
- After Release D (ADR-0004), projects report DORA's five measures from data.

## 9. Consequences

- **New guards are inert on existing projects until they opt in** (rule 3). Existing projects get the protection only when the owner takes each "After upgrading" step; new scaffolds get it all. The risk-register gate is on from the upgrade (D7).
- **The free-plan stack gets stricter** (rule 7): production with user data needs platform backups, or an encrypted nightly dump recorded as an expiring exception.
- **Release A is larger than draft v1's**: it also carries the code-host controls (rule 11), Health's fail-loud fix, and the adr-review work already under `## Unreleased`.
- **Releases B to D wait for their own ADRs**, so their open questions are asked when they're needed.

**Exit cost of each rule** (how a project opts out, and how the playbook would retire it):

| Rule | A project opts out by | The playbook retires it by |
|---|---|---|
| 1, 2, 14, 15 | Nothing to opt out of (playbook-side) | Removing the check from `validate.py` or the selftest |
| 3 | Nothing (it is how the others are adopted) | A major release |
| 4, 5, 6 | Leaving `migrationGuardsFrom` unset, or an expiring exception | Removing the sync guard file (drift shows it `missing`) and `db/schema-fingerprint.sql` |
| 7 | Leaving `productionData` unset, or an expiring exception | Removing the guards; the runbook stays |
| 8 | Leaving `dependencyGuard` unset; an exception per package with an expiry | Removing the guard and the CI job |
| 9 | An *Accepted* High with an expiry; never for a Critical | Removing the gate from `release.yml` (a security change: owner decision) |
| 10 | Quarantine (not for security or workflow guards) | Removing the runner flags |
| 11 | Leaving `controlFiles` unset (the guard warns) | Removing the guard; CODEOWNERS stays the project's |
| 12, 13 | Nothing | Changing `guard:dated` / the release SOP |

## 10. Plan

| Phase | What | Start by | Exit condition | Who |
|---|---|---|---|---|
| 1 | Release A, v2.5: rules 1–14 (BP-08, 13, 18, 19, 23, 24, 25, 28, and the code-host half of BP-07), plus the adr-review work under `## Unreleased` | On acceptance | REQ-001 Done; `guard:upgrade` passes from v2.4.0 | Agent builds; owner merges and releases |
| 2 | ADR-0002 (Release B), ADR-0003 (Release C), ADR-0004 (Release D): each drafted, reviewed and accepted | Within four weeks of Release A; the status report flags one that isn't | REQ-002 AC-1, REQ-003 AC-1, REQ-004 AC-1 | Agent drafts; owner accepts |
| 3 | Releases B, C and D, in any order, each depending on A only | When its ADR is accepted | That ADR's own requirements Done | Same as phase 1 |
| Check by hand | The agent's identity is refused a merge (rule 11); a restore drill on a real database (rule 7) | Before Release A is Verified | Both recorded with dates in §16 | Owner |

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | REQ-001 | AC-1, AC-2 | Guard IDs and registries; the secret guard everywhere |
| 2 | REQ-001 | AC-3, AC-4 | W-1 to W-12; current standards |
| 3 | REQ-001 | AC-5, AC-6 | Upgrade proof; opt-in table |
| 4 | REQ-001 | AC-7 | Expand/contract |
| 5 | REQ-001 | AC-8, AC-9 | Fingerprint; ledger |
| 6 | REQ-001 | AC-10 | Row-level security |
| 7 | REQ-001 | AC-11, AC-12, AC-13 | Runbook and dump; drill date; dump freshness and Health |
| 8 | REQ-001 | AC-14, AC-15 | Offline guard; CI age job |
| 9 | REQ-001 | AC-16 | Risk-register gate |
| 10 | REQ-001 | AC-17, AC-18, AC-19 | Timeouts; quarantine; diff-only prompt |
| 11 | REQ-001 | AC-20 | Control files and agent identity |
| 12 | REQ-001 | AC-21 | Dated guards |
| 13 | REQ-001 | AC-22 | Release scope and rollback runbook |
| 14 | No requirement: `core/validation.md` already requires it ("Writing a new guard test", "Mutate once"), and each pull request's diff-only review checks it | — | |
| 15 | REQ-001, REQ-002, REQ-003, REQ-004 | AC-23, AC-24 (REQ-001); AC-1, AC-2 (REQ-002, REQ-003, REQ-004) | Budgets and the trace step; one ADR per later release |

## 12. Reviews

Round 1 (2026-12-06, five blind reviewers, strongest model). Every finding's outcome is in `docs/research/2026-12-06-adr-0001-review/round1-resolution.md`. Round 2 re-review is pending.

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|
| Developer | Go with conditions | DEV-01 to DEV-05 (blocking) | Accepted: rules 1, 3, 4, 5 and 15 (DEV-05 carried to REQ-002). Open until re-review |
| Security | Go with conditions | SEC-01 to SEC-04 (blocking) | SEC-01, SEC-02: owner decision D9 (rule 11 drafted to option (a)); SEC-03: accepted, rule 9 (D7 for upgraded projects); SEC-04: accepted, rule 8. Open until re-review |
| SRE | Go with conditions | SRE-01 to SRE-05 (blocking) | SRE-01: owner decision D8 (ledger half accepted, rule 5); SRE-02 to SRE-05: accepted, rules 4, 5 and 7. Open until re-review |
| Database | Go with conditions | DB-01 to DB-05 (blocking) | Accepted: rules 3 to 7, §4, §5. Open until re-review |
| Architect | Go with conditions | ARCH-01 to ARCH-05 (blocking) | Accepted: rules 1, 3 and 15, §1 (ARCH-05 carried to REQ-002). Open until re-review |

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | Minimum age for a new dependency? | (a) 14 days (b) 30 days (c) 14 days, and 30 for packages with install scripts | (c): cheap protection against worm-style releases without stalling normal work | (c), accepted as recommended on 2026-12-06 |
| D2 | Version of Release A? | (a) minor, 2.5.0, with every new guard defaulting to pass on existing projects (b) major, 3.0.0, with hand steps | (a): the guards ship with defaults, so no project must change anything by hand | (a), accepted as recommended on 2026-12-06. Carried out by rule 3: guards inert until the project opts in |
| D3 | Production databases on a free plan? | (a) require a plan with backups (b) allow a nightly dump off the platform, recorded as an expiring exception | (b) for small projects, (a) once there are paying users | (b), accepted as recommended on 2026-12-06. Carried out by rule 7 |
| D4 | How is the agent sandbox enforced? | Moved to ADR-0002 (REQ-002, Q-1) in round 1: not needed for Release A | — | Not for this ADR |
| D5 | Platform settings as code? | Moved to ADR-0004 (REQ-004, Q-1) in round 1 | — | Not for this ADR |
| D6 | Paging: which channel, and which hours are covered? | Moved to ADR-0003 (REQ-003, Q-1) in round 1 | — | Not for this ADR |
| D7 | Does the risk-register Release gate apply to an existing project from the upgrade on? (DEV-08, SEC-03) | (a) Yes, fail closed from the upgrade: a project with an open Critical or High must fix it, or accept a High with an expiry, before its next Release. **For:** baseline rule 23 already says this blocks Release, so it enforces an existing rule rather than adding a hand step; a gate that is off by default is the fail-open SEC-03 warns about. **Against:** a project's first Release after `--apply` can fail, which reads as a hand step under D2 (b) Inert until the project opts in (`riskGate: true`), like rule 3. **For:** D2 holds literally. **Against:** existing projects keep a gate that the baseline says exists and doesn't | (a): enforcing a rule the project already agreed to isn't a new obligation; the changelog says it in the first "After upgrading" line, and the check warns on every pull request before Release does | |
| D8 | May a rollback release pass the risk-register gate? (SRE-01) | (a) An owner-only `rollback` input, allowed only for a commit that is an ancestor of the last release tag; the gate is skipped and the skip written to the run summary and the tag notes. **For:** a SEV1 is often an open High, and the fix is to go back. **Against:** a bypass of a security gate, even if owner-only and recorded (b) No bypass: the owner records the incident's finding as *Accepted* with a short expiry, then rolls back. **For:** one path, no bypass. **Against:** an edit to a control file mid-incident, which needs the required approval (rule 11) | (a): the commit was released before, so the gate adds nothing a rollback can make worse; the record keeps it visible | |
| D9 | How do the code-host controls (SEC-01, SEC-02) reach existing projects, given D2? | (a) In Release A: new scaffolds get CODEOWNERS on the control files and the `new-project` checklist; on existing projects `guard:control-files` warns until `controlFiles: true`, and the first "After upgrading" step says to set up the agent identity and the required approval and to record the gap in the risk register until done. **For:** keeps 2.5 minor; the gap is visible. **Against:** an existing project's gates stay agent-writable until the owner acts (b) Required in Release A, which becomes 3.0.0. **For:** closes SEC-01 everywhere. **Against:** reverses D2's intent (c) Defer to ADR-0002 with the sandbox. **For:** one change for agent permissions. **Against:** Release A's new gates are agent-writable for a whole release | (a): it closes the gap for new projects now, keeps D2, and makes the remaining gap a tracked risk; rule 11 is drafted this way | |

## 14. References

- The synthesis: *SDLC Best Practices: Five-Role Review of the Playbook (v2.4.0)*, the owner's Claude doc, with the five reports in its tabs
- Round 1 reviews and resolution: `docs/research/2026-12-06-adr-0001-review/`
- `core/process/decisions-and-reviews.md`, `core/process/requirements-and-traceability.md`, `core/process/playbook-versions.md`, `core/validation.md`, `core/security/security-baseline.md`
- OWASP Top 10:2025, ASVS 5.0, OWASP Agentic Top 10, SLSA v1.1, DORA metrics guide, Google SRE workbook (sources listed in the synthesis); the database platform's backups documentation (fetched 2026-12-06 by the database reviewer)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|
| | | |

## 16. Implementation notes

(None yet.)
