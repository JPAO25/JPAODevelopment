# ADR-0001: Close the gaps the five-role SDLC review found: decide Release A now, and give Releases B to D their own ADRs

**Status:** Accepted (approved by the owner 2026-12-06). Reviewed in 3 rounds. Release A built and released as v3.0.0 (2026-12-07); not yet checked by hand ([delivery record](delivery-record.md), [checklists A to C](verify-by-hand.md)).
**Date:** 2026-12-06
**Deciders:** the owner. Written with Claude.
**Builds on:** the five-role review of v2.4.0 (software developer, cybersecurity, SRE, software architect, cloud), its synthesis *SDLC Best Practices: Five-Role Review of the Playbook (v2.4.0)*, and the batched-release rule in `AGENTS.md`
**Serves:** the Definition of Success (`docs/definition-of-success.md`), items 1, 6 and 9; REQ-001 to REQ-004
**Amended by:** the dated rows in §15 (the release number, twice)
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
  - **no stack ships the schema fingerprint**: each project writes its own from a comment in `release-check.mjs:7-8`, reached only through the project's own `health()`; that formula covers functions only and drops functions with default grants (`proacl` is NULL);
  - nothing records which migrations a database has applied;
  - there is no backup or restore runbook, and a free-plan production database gets no platform backups.
- **The upgrade path can't carry new guards by itself:** seed files (the Node `check` script, the project config, the risk register, the docs index, the Health script) never change on upgrade; `--apply` doesn't write new seed files; the docs guard fails on a page missing from the docs index; and the only proof of an upgrade is a hand step in the release pull request.
- **The agent era:**
  - the coding agent is governed by prose: no AI adapter ships a sandbox or permission config, and AI adapters have no way to ship files to a project;
  - the agent can write the files the new gates would read (the risk register, the project config, a migration header), and "Protect main" requires no approval;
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

This ADR decides **Release A** in full. Releases B, C and D are named here, with their scope, and each is decided by its own ADR (rule 15). Each rule states the decision and its invariant; the lists, cases and fixtures are in REQ-001's criteria.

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

**Guard IDs.** "Enforced by" names guards by ID (`guard:<id>`) or says `review`. **Project guards** are registered in each stack's `adapter.json`; **playbook guards** (steps of `validate.py` or the selftest, run in this repository) in `index.json`. New project guards: `guard:secrets`, `guard:opt-in`, `guard:migration-contract`, `guard:fingerprint`, `guard:ledger`, `guard:rls`, `guard:drill-date`, `guard:dump-freshness`, `guard:health-fails-loud`, `guard:dependencies`, `guard:dependency-age`, `guard:risk-register`, `guard:test-timeout`, `guard:quarantine`, `guard:control-files`, `guard:dated`; existing: `guard:workflows`, `guard:docs`, `guard:sbom`. New playbook guards: `guard:enforced-by`, `guard:wrong-claims`, `guard:upgrade`, `guard:trace`, `guard:fingerprint-sql`; existing checks given IDs: `guard:budgets` (context budgets), `guard:changelog` (the changelog-order check). Every guard that reads a `v*` tag (a release, or a commit "released before") trusts it only if the tagged commit is on `production`, which only the bot can write (REQ-001 AC-26).

1. **Every "Enforced by" names a registered guard ID or says `review`** (BP-23's "enforced claims" half):
   - a project guard maps, per stack, to a `sync` file containing a test or step whose name starts with the ID, or to `null` with a reason from that guard's fixed list (for example `no database`); `guard:secrets`, `guard:workflows`, `guard:opt-in`, `guard:control-files`, `guard:risk-register` and `guard:dependencies` are never `null`;
   - a new `schemas/adapter.schema.json` validates the map; a playbook guard maps to a step that prints its ID, and `validate.py` checks it does;
   - a rule that only some stacks carry out says so through the maps, never by naming a stack in `core/`;
   - the grammar lives in `core/validation.md`, "Writing a new guard test", and covers the three forms "Enforced by" takes today.

   *Enforced by* `guard:enforced-by`, and `guard:secrets` in all three stacks.
2. **Wrong and outdated claims are fixed before new rules are added**, from REQ-001's closed list (W-1 to W-12, with file and line): each is made true by a guard in this release or rewritten to `review`. The move to OWASP Top 10:2025 and ASVS 5.0 (BP-23) names the edition wherever a category ID is used. *Enforced by* `guard:wrong-claims` (the old text of each claim is absent) and `guard:enforced-by`.
3. **Upgrades stay hands-free: every new guard is inert until the project opts in** (D2, for this release and every later one; *changed 2026-12-30:* v4.0.0 requires every opt-in, §15):
   - opt-ins are keys of an `optIns` object in `.playbook.json`, beside `exceptions`, validated by `project.schema.json` and, in a project, by the synced `guard:opt-in` file's key list: an unknown or misspelled key, at the top level too, fails and names itself; an absent key skips the guard and prints its name; new scaffolds set every key;
   - opt-ins only ratchet up: removing a key, the `optIns` object or `.playbook.json`, turning a key off or raising a cutoff fails unless the same pull request adds an exception that names the key and expires within 90 days (no exception covers a removed object or file);
   - what a seed file needs ships as a sync file it already runs, never as an edit to the seed file; the docs guard accepts a page that `.playbook.json` lists as `sync`;
   - REQ-001's opt-in table lists every new guard and assertion, including the two on from the upgrade (`guard:secrets`; `guard:risk-register` under D7), and the changelog's "After upgrading" lists the opt-ins in order;
   - opt-ins accumulate until the next major release, which turns them on by default; until then the status report lists each guard a project still has off.

   *Enforced by* `guard:opt-in` (an absent-key case per guard, the schema, and the ratchet against the pull request's base) and `guard:upgrade` (REQ-001 AC-5: from the last release tag, which Check fetches and whose absence fails the step, the project's own drift script runs `--apply`, and the check passes with no edit by hand).
4. **Migrations work with the code before them: expand, then contract** (BP-24):
   - a migration that may break the previous release carries `-- contract: <expand migration number> after v<release>`; the flagged statements are REQ-001 AC-7's list (every drop and rename among them);
   - a contract migration reaches production only once production's last release tag is at least one release past the named release: checked in the pull request's check, as the first step of applying it to production (the **apply-migration** steps, after a fresh backup), and again at Release;
   - undoing a contract takes a restore, not a new migration;
   - the guard applies from the `migrationGuardsFrom` opt-in.

   *Enforced by* `guard:migration-contract` and `guard:ledger`.
5. **Release proves the database matches, for the commit being released** (BP-25):
   - the playbook ships `db/schema-fingerprint.sql` (`sync`, idempotent, applied by the **apply-migration** steps before any numbered migration and again whenever its `version` changes): it creates the `migration_ledger` table and an internal `playbook_schema()` that returns versioned, keyed sections (REQ-001 AC-8) and keeps v2.4's top-level `fingerprint` and `items`;
   - a project's `health()` returns `playbook_schema()` under `schema`: new scaffolds ship it; on an existing project the opt-in step is applying the file, pointing `health()` at it and setting `optIns.schemaFingerprint`; until the key is set `release-check` passes the old shape with "functions only" and names the step, and once it is set the old shape fails;
   - `release-check` compares every section both databases report and fails on a difference or a version mismatch, naming it and saying what to apply;
   - the ledger is compared with the released commit's migrations from the cutoff on: behind fails; ahead fails only for a contract migration whose named release the released commit doesn't contain, so a one-release rollback after a contract still passes.

   *Enforced by* `guard:fingerprint` and `guard:ledger`.
6. **Every table has row-level security and no policies, and no view gets around it** (baseline rule 3, made a guard): from the `migrationGuardsFrom` opt-in, a table created without row-level security in the same file fails, as do a policy off the project's allowlist and a view that gets around it (cases in REQ-001 AC-10). Baseline rule 3's "Enforced by" becomes `guard:rls`. *Enforced by* `guard:rls`.
7. **Data can be restored, and the backup and the monitor can't fail silently** (BP-28, and BP-30's fail-loud half):
   - a tool-free backup-and-restore standard (RPO, RTO, the honest free-plan RPO of up to 24 hours) and a stack runbook;
   - under D3(b), an encrypted nightly dump to one private store (REQ-001 AC-11), whose time is recorded only after the upload is confirmed;
   - the synced Health workflow opens an issue when the last dump is more than 26 hours old, or, under `productionData` with a D3(b) exception, when none is recorded; its issue step always runs, under a step limit below the job's;
   - the restore drill decrypts with the offline key into a throwaway database (never staging), passes the fingerprint and ledger check, records its restore time against the RTO, and stops at a time limit; under `productionData` it is at most 92 days old.

   *Enforced by* `guard:drill-date`, `guard:dump-freshness`, `guard:health-fails-loud` and `guard:docs` (an exception without an expiry fails).
8. **Dependencies are exact, locked, from the registry, and old enough** (BP-18, D1), from the `dependencyGuard` opt-in:
   - **offline, in the check:** exact versions, a lockfile with integrity hashes for every entry, registry-only specifiers and `resolved` hosts, hashed installs on the Python stack, and a tech-stack row per direct dependency;
   - **in CI, as a step of the required check job:** the publish time of every lockfile entry new against the base, read from the fixed registry whatever the project's registry settings say, fails when younger than D1 allows, and fails closed on a network error; a security patch that's too young goes through an expiring per-package exception (the release runbook's hotfix path);
   - synced workflows install only from a lockfile, with scripts off.

   *Enforced by* `guard:dependencies`, `guard:dependency-age`, `guard:sbom` and `guard:workflows`.
9. **The risk register gates Release, and the gate fails closed** (BP-19): in Release's no-secrets `pick` job (checkout without persisted credentials), reading `origin/main`'s register, it blocks any Critical or High that isn't *Fixed*, *Fixed (verified)*, or a High *Accepted* within baseline rule 24's 30 days; a Critical or High row whose status or dates it can't read fails it; Medium and Low rows don't stop it. In the check the same parser only warns, naming each row it can't read. Existing projects follow D7; rollbacks follow D8. *Enforced by* `guard:risk-register` and `guard:workflows`.
10. **Tests tell the truth, and review looks for agent mistakes** (BP-13, BP-08):
    - every test has a time limit and fails by name: Python through a synced runner; Node in new scaffolds, while an existing Node `check` warns with the one-line opt-in;
    - a quarantine list with an owner and an expiry per test, at most five; security and workflow guard tests can't be quarantined;
    - the diff-only prompt asks for invented imports or APIs, deleted or loosened tests, and new mocks.

    *Enforced by* `guard:test-timeout`, `guard:quarantine`, and `review` (the **independent-review** skill text).
11. **The agent can't approve its own gates** (the code-host half of BP-07, as D9 decides):
    - each stack lists its **control files** in `adapter.json` (REQ-001 AC-20), the project config, `.playbook.json`, registry settings and CODEOWNERS among them; new scaffolds' CODEOWNERS covers them on every profile;
    - the `new-project` checklist: the agent works under its own identity; "Protect main" requires code-owner review, dismisses stale approvals and requires approval of the most recent push, with no bypass for that identity; a `v*` tag ruleset lets only the bot create, move or delete release tags; the agent's environment holds no production, bot-key or publish secret;
    - a no-secrets CI job lists the control files and opt-in keys a pull request changes in its summary, and the required job runs the six never-`null` guards' tests directly, so a seed `check` script can't drop them.

    *Enforced by* `guard:control-files`, and `review`: a dated hand check (§16) that the agent's identity is refused a merge with no approval, and after pushing past the owner's approval, and is refused a `v*` tag push.
12. **Dated guards warn first, and block neither staging nor a rollback:** a new dated guard (drill age, quarantine expiry, risk due dates) warns in the check from 14 days before its date; after it, it fails in the synced Health workflow (which opens an issue) and at Release, except that at Release it only warns, in the run summary, for a commit released before (the second parent of a `v*` tag whose commit is on `production`). A stack with neither Health nor Release only warns. The existing exception-expiry check also warns from 14 days ahead; its failure after expiry is unchanged. *Enforced by* `guard:dated` and `guard:workflows`.
13. **Each group ships as one batched release, and can be rolled back:** work pull requests add lines under `## Unreleased`; one release pull request bumps the version and says what else `## Unreleased` carries (Release A also ships the adr-review work). In a project, a playbook release is rolled back by reverting its one "Playbook vX.Y.Z" pull request and re-adding the previous `.skill` files; the database side stays, because the previous `release-check` still reads it. `core/process/playbook-versions.md` says so. *Enforced by* `guard:changelog`, `guard:upgrade` (which also runs the previous `release-check` against the new database side), and `review` (`AGENTS.md`, "Releasing a playbook version").
14. **Every new guard proves itself:** it ships with a known-bad and a known-good input, and is broken once on purpose before merging. *Enforced by* `review`: `core/validation.md`, "Writing a new guard test" and "Mutate once", checked in each pull request's diff-only review.
15. **Releases B, C and D are each decided by their own ADR, and none raises a context budget:**
    - ADR-0002 (Release B, agent era), ADR-0003 (Release C, operate) and ADR-0004 (Release D, architecture) are written when their release starts, each depending on Release A only, and accepted before their first build pull request;
    - each answers the practices and carried findings (blocking ones marked) that REQ-002, REQ-003 and REQ-004 list, gives every rule a guard ID or `review`, keeps rule 3, and states each rule's exit cost;
    - new practice text goes in new standard files listed in `index.json`, loaded only by the skills that need them; an existing standard changes only by replacing lines;
    - the selftest runs the trace check on this repository's own `docs/`, in quick mode too.

    *Enforced by* `guard:budgets`, `guard:trace` and `guard:docs`.

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Ship all 34 practices in one major release** | Rejected: too big to review, and one stuck item would hold back the data-safety fixes |
| **B: One release per practice** | Rejected: it's the per-PR release cadence the owner retired on 2026-12-06 |
| **C: Four batched releases, all decided in this ADR** | Rejected in round 1: rules for B to D were task lists, not decisions, and their open questions (D4 to D6) would have blocked Release A from starting |
| **C2: Decide Release A here; B, C and D each by its own ADR, depending on A only (chosen)** | Release A fixes what the playbook already promises and puts data safety first; later releases are decided when they start, with this ADR's findings carried in their requirements |
| **D: New skills for each gap** | Rejected for now: the owner asked for SOPs and practices, not more skills. Most gaps are a rule plus a guard in an existing standard |

## 4. Security (against the baseline)

Release A closes the P0 gaps that need no agent tooling: dependency intake (rule 8), the risk register at Release (rule 9), row-level security and the full fingerprint (rules 5 and 6), opt-ins the agent can't quietly lower (rule 3), and the code-host half of the agent's permissions (rule 11). The agent sandbox config waits for ADR-0002. Release A adds one host (the package registry, read by the CI age step) and, on free-plan projects under D3(b), one secret (the database password for the dump) and one key held offline. The agent-era threats are the OWASP Agentic Top 10's ASI01 (goal hijack), ASI02 (tool misuse), ASI03 (identity and privilege abuse) and ASI04 (agentic supply chain).

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| Production database | A migration | Repo → live database | A destructive or unguarded change; no way back | Rules 4–6: `guard:migration-contract` (before applying too), `guard:rls`, `guard:ledger` at Release |
| The dependency tree | An agent adding a package; the registry's answers | Registry → repo and CI | An invented, brand-new or compromised package, a non-registry source, or a mirror that lies about age | Rule 8: `guard:dependencies` (`resolved` hosts), `guard:dependency-age` (fixed registry, fails closed, in the required job), `guard:workflows` |
| The gates themselves: guards, register, project config and opt-ins, CODEOWNERS, workflows | A pull request the agent writes | Agent session → `main` | The agent lowers a severity or an opt-in, quarantines a guard, or edits a guard and its fixture | Rule 3's ratchet (`guard:opt-in`); rule 11 (`guard:control-files`, code-owner review of the latest push); rules 9 and 10. On existing projects the required approval exists only once the owner acts (D9) |
| `main`, release tags and production | The coding agent's identity | Agent session → code host and cloud | Merging, pushing, tagging a release (to pass the contract, ledger and dated guards) or writing to production without the owner | Rule 11: own identity, required approval, a `v*` tag ruleset, no production secrets (hand check in §16); guards trust only tags on `production` (AC-26); the sandbox config in ADR-0002 |
| Release's risk gate | A rollback input (if D8 is (a)) | Owner's run → production | Releasing past an open finding | D8 (a): owner-only, a previously released commit only, an open Critical still blocks, the skip recorded |
| The bot App's private key, health and staging tokens | A workflow | Workflow → secrets | Theft through a job that runs PR or registry code | Rule 9 gate in the no-secrets `pick` job; rule 8's locked installs before the Access secrets; `guard:workflows` |
| The production dump | The nightly dump job | Database → off-platform store | Personal data read from an artifact or store | Rule 7: encrypted on the runner, one private store, retention; `guard:health-fails-loud` fails an unencrypted upload |
| The agent's own goal | Untrusted content: issues, fetched pages, package READMEs, a diff aimed at the reviewer | Outside text → agent session | Goal hijack (ASI01) | Rule 10's diff-only checks; rule 11's required approval; the full control in ADR-0002 |
| The `.skill` files | A playbook release | Release → each owner's agent | A tampered skill bundle | ADR-0002: a read-only build, attested digests, a documented verify step (test named there) |

## 5. Privacy

Under D3(b) a free-plan project copies its production data, personal data included, to a new place: one named private store, encrypted before it leaves the runner, with a retention period recorded under baseline rule 30. A restore drill restores into a throwaway database, never staging. Nothing else changes what a project collects. The identity inventory (ADR-0003) lists accounts and machine identities, never secrets.

## 6. Reliability

Release A puts a way back in place before anything else: expand/contract checked before a contract reaches production, the full fingerprint, the ledger read at the released commit, restores, and a monitor that can't fail silently.
- **Upgrading:** `guard:upgrade` upgrades a project scaffolded from the last release, with a realistic history, in every full selftest run, within a time limit.
- **A project that doesn't upgrade** stays on its version: `playbook-drift.mjs` applies nothing until the owner runs `--apply`.
- **Rolling back an upgrade** (there is no downgrade in the drift tool): revert the one "Playbook vX.Y.Z" pull request and re-add the previous `.skill` files; the database side stays (rule 13).
- **Rolling back production** releases an earlier commit: the ledger compares that commit's migrations and passes a one-release rollback after a contract (rule 5); dated guards only warn for a commit released before (rule 12); D8 decides the risk gate.

## 7. Accessibility

No change.

## 8. Measures

- Release A closes the practices it lists: REQ-001's criteria pass.
- After Release A, `guard:enforced-by` reports zero references to guards that don't ship.
- After Release A, `guard:upgrade` passes on every stack with zero edits by hand.
- After Release D (ADR-0004), projects report DORA's five measures from data.

## 9. Consequences

- **New guards are inert on existing projects until they opt in** (rule 3; until v4.0.0, §15), and an opt-in, once taken, can't be dropped without an expiring exception. Existing projects get the protection only when the owner takes each "After upgrading" step; new scaffolds get it all. The secret guard, and the risk-register gate under D7(a), are on from the upgrade.
- **The free-plan stack gets stricter** (rule 7): production with user data needs platform backups, or an encrypted nightly dump recorded as an expiring exception.
- **Release A is larger than draft v1's**: it also carries the code-host controls (rule 11), Health's fail-loud fix, and the adr-review work already under `## Unreleased`.
- **Releases B to D wait for their own ADRs**, so their open questions are asked when they're needed.

**Exit cost of each rule** (how a project opts out, and how the playbook would retire it):

| Rule | A project opts out by | The playbook retires it by |
|---|---|---|
| 1, 2, 14, 15 | Nothing to opt out of (playbook-side) | Removing the check from `validate.py` or the selftest |
| 3 | Nothing (it is how the others are adopted) | A major release |
| 4, 6 | Not setting `migrationGuardsFrom`; once set, an expiring exception | Removing the sync guard file (drift shows it `missing`) |
| 5 | Not pointing `health()` at `playbook_schema()` ("functions only") | Removing `db/schema-fingerprint.sql` and the `release-check` sections |
| 7 | Not setting `productionData`; once set, an expiring exception | Removing the guards; the runbook stays |
| 8 | Not setting `dependencyGuard`; an exception per package with an expiry | Removing the guard and the CI step |
| 9 | An *Accepted* High within 30 days; never for a Critical | Removing the gate from `release.yml` (a security change: owner decision) |
| 10 | Quarantine (not for security or workflow guards) | Removing the runner flags |
| 11 | Not setting `controlFiles` (the guard warns); once set, an expiring exception | Removing the guard; CODEOWNERS stays the project's |
| 12, 13 | Nothing | Changing `guard:dated` / the release SOP |

## 10. Plan

| Phase | What | Start by | Exit condition | Who |
|---|---|---|---|---|
| 1 | Release A, v2.5: rules 1–14 (BP-08, 13, 18, 19, 23, 24, 25, 28, and the code-host half of BP-07), plus the adr-review work under `## Unreleased` | On acceptance | REQ-001 Done; `guard:upgrade` passes from v2.4.0 | Agent builds; owner merges and releases |
| 2 | ADR-0002 (Release B), ADR-0003 (Release C), ADR-0004 (Release D): each drafted, reviewed and accepted | Within four weeks of Release A; the status report flags one that isn't | REQ-002 AC-1, REQ-003 AC-1, REQ-004 AC-1 | Agent drafts; owner accepts |
| 3 | Releases B, C and D, in any order, each depending on A only | Within four weeks of its ADR's acceptance; the status report flags one that hasn't started | That ADR's own requirements Done | Same as phase 1 |
| Check by hand | The agent's identity is refused a merge, with no approval and after pushing past one, and a `v*` tag push (rule 11); a restore drill on a real database (rule 7); the database checks and a rollback on the real platform. [Checklists A, B and C](verify-by-hand.md) | Before Release A is Verified | All three recorded with dates in §16 and the [delivery record](delivery-record.md) | Owner |

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | REQ-001 | AC-1, AC-2, AC-27 | Guard registries and schema; the secret guard everywhere; never-`null` guards run directly |
| 2 | REQ-001 | AC-3, AC-4 | W-1 to W-12; current standards |
| 3 | REQ-001 | AC-5, AC-6, AC-25 | Upgrade proof; validated, ratcheted opt-ins that can't be removed or misspelled |
| 4 | REQ-001 | AC-7, AC-26 | Expand/contract, checked before applying, against trusted tags |
| 5 | REQ-001 | AC-8, AC-9, AC-25, AC-28, AC-29 | Fingerprint, its opt-in key, its test and who applies it; ledger |
| 6 | REQ-001 | AC-10 | Row-level security and views |
| 7 | REQ-001 | AC-11, AC-12, AC-13 | Runbook and dump; drill date; dump freshness and Health |
| 8 | REQ-001 | AC-14, AC-15 | Offline guard; CI age step |
| 9 | REQ-001 | AC-16 | Risk-register gate |
| 10 | REQ-001 | AC-17, AC-18, AC-19 | Timeouts; quarantine; diff-only prompt |
| 11 | REQ-001 | AC-20, AC-26, AC-27 | Control files, agent identity, tag ruleset |
| 12 | REQ-001 | AC-21, AC-26 | Dated guards; "released before" from trusted tags |
| 13 | REQ-001 | AC-22 | Release scope and rollback runbook |
| 14 | No requirement: `core/validation.md` already requires it ("Writing a new guard test", "Mutate once"), and each pull request's diff-only review checks it | — | |
| 15 | REQ-001, REQ-002, REQ-003, REQ-004 | AC-23, AC-24 (REQ-001); AC-1, AC-2 (REQ-002, REQ-003, REQ-004) | Budgets and the trace step; one ADR per later release |

## 12. Reviews

Three rounds, five roles (developer, security, SRE, database, architect), every reviewer and resolver on the strongest model, 2026-12-06. Round 1: 91 findings, 87 accepted, 0 rejected, 4 owner decisions. Round 2: 51 (11 still open, 40 new), 46 accepted, 0 rejected, 5 owner decisions. Round 3: 22 conditions and findings, 19 accepted, 0 rejected, 3 owner decisions (D7 to D9). Outcomes: `round1-resolution.md` to `round3-resolution.md` in `docs/research/2026-12-06-adr-0001-review/`.

| Reviewer | Final verdict (round 3) | Round-3 conditions | Resolution |
|---|---|---|---|
| Developer | Go, with conditions | DEV-R3-01, DEV-R3-02; DEV-R3-03 (nice to have) | REQ-001 AC-28 (`guard:fingerprint-sql`, "did not run" without Postgres); AC-29 and rule 5 (who applies the fingerprint file); AC-25 (no base: the ratchet skips with a message) |
| Security | Go, with conditions | SEC-R2-01, SEC-R3-01, SEC-R3-02 (blocking); SEC-R2-06, SEC-R3-03; the SEC-R2-03 build note; D7 and D9 knowing their trade-offs | AC-25 and rule 3 (90-day cap, object or file removed, unknown top-level key); AC-26, rules 11 and 12 (tag ruleset, tags trusted only on `production`); AC-27 and rule 11 (guards run directly, `package.json` a control file); AC-16 (future Date, placeholder rows); AC-14, AC-15; owner: D7, D9 |
| SRE | Go, with conditions | D8; where the dump time is recorded; W-10; SRE-R3-01; SRE-R2-06 (optional) | Owner: D8, with the runbook step for either answer; AC-11, AC-13 (one named place); W-10 and AC-3; AC-22 (re-tag after a tagging failure); AC-7 (pre-apply refuses a stale dump) |
| Database | Go, with conditions | DB-R3-01, DB-R3-02; `alter view … security_invoker = false` (nice to have) | AC-7 (drop-and-create exempt only for objects without data); AC-25, AC-8 and rule 5 (`optIns.schemaFingerprint`, merged with SEC-R2-01); AC-10 |
| Architect | Go, with conditions | ARCH-R3-01; D7 to D9 decided before acceptance; ARCH-R3-02 and rule 6's list (optional) | AC-25 (merged with SEC-R2-01); owner: D7 to D9; AC-1 and rule 1 (playbook steps print their ID); rule 6 trimmed |

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | Minimum age for a new dependency? | (a) 14 days (b) 30 days (c) 14 days, and 30 for packages with install scripts | (c): cheap protection against worm-style releases without stalling normal work | (c), accepted as recommended on 2026-12-06 |
| D2 | Version of Release A? | (a) minor, 2.5.0, with every new guard defaulting to pass on existing projects (b) major, 3.0.0, with hand steps | (a): the guards ship with defaults, so no project must change anything by hand | (a), accepted as recommended on 2026-12-06. Carried out by rule 3: guards inert until the project opts in |
| D3 | Production databases on a free plan? | (a) require a plan with backups (b) allow a nightly dump off the platform, recorded as an expiring exception | (b) for small projects, (a) once there are paying users | (b), accepted as recommended on 2026-12-06. Carried out by rule 7 |
| D4 | How is the agent sandbox enforced? | Moved to ADR-0002 (REQ-002, Q-1) in round 1: not needed for Release A | — | Not for this ADR |
| D5 | Platform settings as code? | Moved to ADR-0004 (REQ-004, Q-1) in round 1 | — | Not for this ADR |
| D6 | Paging: which channel, and which hours are covered? | Moved to ADR-0003 (REQ-003, Q-1) in round 1 | — | Not for this ADR |
| D7 | Does the risk-register Release gate apply to an existing project from the upgrade on? (DEV-08, SEC-03) | (a) Yes, fail closed from the upgrade: a project with an open Critical or High, or a High accepted for longer than baseline rule 24's 30 days, must fix it or re-accept it before its next Release. The parser fails only on a Critical or High row it can't read, and passes the v2.4 template register. **For:** baseline rules 23 and 24 already say this; a gate off by default is the fail-open SEC-03 warns about, and the security reviewer closes SEC-03 only under (a). **Against:** a project's first Release after `--apply` can fail, which reads as a hand step under D2 (b) Inert until `optIns.riskGate`, like rule 3. **For:** D2 holds literally. **Against:** existing projects keep a gate the baseline says exists and doesn't; the key is one the agent could leave unset | (a): enforcing a rule the project already agreed to isn't a new obligation; the changelog says it in the first "After upgrading" line, and the check warns on every pull request before Release does | (a), accepted as recommended on 2026-12-06 |
| D8 | May a rollback release pass the risk-register gate? (SRE-01; narrowed by SEC-R2-07, SRE-R2-07) | (a) An owner-only `rollback` input, accepted only for a commit released before (the second parent of a `v*` tag's commit, not merely an ancestor); an open Critical still blocks; the skip goes in the run summary and the tag notes. Fixtures: rollback with an open High passes and is recorded; the same without the input fails; with an open Critical fails; an unreleased ancestor fails; a commit tagged off `production` fails (AC-26). **For:** a SEV1 is often an open High, and the fix is to go back to code that already ran in production. **Against:** a bypass of a security gate, even if narrow, owner-only and recorded (b) No bypass: the owner records the incident's finding as *Accepted* (within 30 days), then rolls back. **For:** one path, no input to misuse. **Against:** an edit to a control file mid-incident, which needs the required approval (rule 11) | (a), as narrowed: the commit ran in production before, Criticals still block, and the record keeps it visible. Dated guards don't need this input: rule 12 already only warns for a released commit. Either way (SRE, round 3): under (a) AC-16 gets the five fixtures before the build PR merges; under (b) the release runbook's rollback section says to accept the finding first | (a), accepted as recommended on 2026-12-06 |
| D9 | How do the code-host controls (SEC-01, SEC-02) reach existing projects, given D2? | (a) In Release A: new scaffolds get CODEOWNERS on the control files (rule 11's list) and the `new-project` checklist with the three ruleset settings; on existing projects `guard:control-files` warns until `optIns.controlFiles`, and the first "After upgrading" step says to set up the identity and ruleset, and until then to record the gap in the register as a High *Accepted* for 30 days, so it comes back each month without blocking the first Release (recording it as Medium would never resurface; as an open High it would block, a hand step, SEC-R2-08). **For:** keeps 2.5 minor; the gap is visible and recurring. **Against:** an existing project's gates stay agent-writable until the owner acts (b) Required in Release A, which becomes 3.0.0. **For:** closes SEC-01 everywhere. **Against:** reverses D2's intent (c) Defer to ADR-0002 with the sandbox. **For:** one change for agent permissions. **Against:** Release A's new gates are agent-writable for a whole release | (a), with the High accepted for 30 days: it closes the gap for new projects now, keeps D2, and makes the remaining gap a risk the owner re-accepts monthly; rule 11 is drafted this way | (a), accepted as recommended on 2026-12-06 |

## 14. References

- The synthesis: *SDLC Best Practices: Five-Role Review of the Playbook (v2.4.0)*, the owner's Claude doc, with the five reports in its tabs
- Reviews and resolutions: `docs/research/2026-12-06-adr-0001-review/`
- `core/process/decisions-and-reviews.md`, `core/process/requirements-and-traceability.md`, `core/process/playbook-versions.md`, `core/validation.md`, `core/security/security-baseline.md`
- OWASP Top 10:2025, ASVS 5.0, OWASP Agentic Top 10, SLSA v1.1, DORA metrics guide, Google SRE workbook (sources listed in the synthesis); the database platform's backups documentation (fetched 2026-12-06 by the database reviewer)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|
| 2026-12-06 | Release A ships as **v2.6.0**, not 2.5.0: the owner released v2.5.0 for the adr-review work (#18) before Release A's first part merged. D2's decision (minor, no hand steps) is unchanged; only the number moved | The Release A release pull request |
| 2026-12-07 | Release A ships as **v3.0.0**, not 2.6.0. D2 decided a minor release with no hand steps, but the build added two: D7 (a) turns the risk-register gate on from the upgrade, and the SBOM must be regenerated once. AGENTS.md rule 1 makes that a major bump. The owner was told before the release pull request | The Release A release pull request |
| 2026-12-30 | **Release C (ADR-0003, REQ-003) is deferred by the owner**, with no date. Phase 2's four-week target no longer applies to it. ADR-0002 and ADR-0004 go ahead | The ADR-0005 close-out pull request |
| 2026-12-30 | The **architecture reviewer role** (REQ-004, P-2) ships before ADR-0004, an exception to rule 15's order. The owner asked for every finding left by the skill assessment to be finished, this one included, rather than wait for Release D. Rule 15 stands for the rest of Release D | The pull request that closes the assessment's findings |
| 2026-12-30 | **v4.0.0 requires every opt-in** v3.0.0 had, plus `openApi` and `workflowHardening`, as rule 3 said the next major release would. The guards that ADR-0002 and ADR-0004 add in the same release arrive off, and the major release after it requires them. The owner chose it over waiting for v5.0.0. A key that isn't set fails the check and says how to set it, rather than being switched on by the upgrade, because three of them are true only once a person has done something (a restore drill, a file applied to the databases, a described interface). An exception of up to 90 days covers one that isn't ready | The pull request that turns the opt-ins on |
| 2026-12-30 | **[ADR-0004](0004-checkable-architecture.md) accepted**, amending three rules for Release D. Rule 3: a new scaffold sets every opt-in key except `platformDrift`, which its setup steps turn on. Rule 12: a passed review date of an ADR or a technology only warns. Rule 13: see ADR-0004's rollback steps for a project that has opted in | ADR-0004, REQ-009 to REQ-011 |

## 16. Implementation notes

### Step 1, part A1 (2026-12-06, #19)

Rules 1 and 2: guard registries in each stack's `adapter.json` and in `index.json`, the "Enforced by" grammar checked by `scripts/validate.py` (`scripts/guards.py`), `guard:secrets` in all three stacks, and W-3, W-4, W-6, W-7, W-8, W-9 and W-10 fixed, kept fixed by `guard:wrong-claims`. W-1, W-2, W-5, W-11 and W-12 follow in later parts.

**Diff-only review:** 17 findings (2 blocking, 8 should fix, 7 minor), all fixed with tests except two left with reasons in #19: the schema `$id` keeps the repository URL like every other schema, and two `none` entries stand because their rule is database-only or their test skips without a site.

**Known limits:** a guard test that skips when its input is absent still counts as registered (`core/validation.md` now says so).


### Step 1, part A3 (2026-12-06)

Rules 4 to 8: `core/engineering/data-evolution.md`; cloudflare-supabase's `db/schema-fingerprint.sql` (ledger and sectioned fingerprint), `scripts/release-check.mjs` (section comparison, ledger against the released commit, trusted tags, `--pre-apply`), and `guard:migration-contract`, `guard:rls`, `guard:fingerprint`, `guard:ledger` and `guard:fingerprint-sql`. W-12 fixed.

**Deviations from REQ-001:** `guard:fingerprint-sql` runs on Postgres 16 installed by Check (and on any machine with its binaries, or `PLAYBOOK_PGURL`), not a CI service container, and is required only when the database templates change; elsewhere it says it did not run. The pre-apply check against the last dump's time (AC-7's dump clause) moves to part A4, which records that time.

### Step 1, part A4 (2026-12-06)

Rules 7 and 12, and AC-7's dump clause: `core/runbooks/backup-and-restore.md`; cloudflare-supabase's Dump workflow, `scripts/ops-check.mjs`, a Health workflow that fails loud, Release's dated step, and `--pre-apply --dump-at --session-start`; `guard:dated`, `guard:drill-date`, `guard:dump-freshness` and `guard:health-fails-loud`. W-11 made true for Health.

**Deviations from REQ-001:** the dump time's one place is the production database's `settings.last_dump_at`, read through `health()` with the token (Health already reaches it; nothing new to grant). An exception without an expiry is failed by `guard:exceptions`, which already required one, rather than `guard:docs`. The dump goes to an S3-compatible bucket with `curl --aws-sigv4`, so the workflow adds no package. Still to check by hand: one real Dump run and one restore drill (§13's hand check).

### Step 1, part A5a (2026-12-07)

Rule 9 with D7 (a) and D8 (a): `scripts/risk-gate.mjs` (and `risk_gate.py`), Release's pick-job gate on `origin/main`'s register, the owner-only `rollback` input for a commit released before, and `guard:risk-register` with AC-16's fixtures and D8's five. W-5 made true. Rule 8 (dependencies) follows as part A5b, a separate pull request.

**Deviation:** the gate's "released before" check for a rollback is `scripts/ops-check.mjs --released-before`, the same trusted-tag reading the dated guards use (AC-26).
### Step 1, part A5b (2026-12-07)

Rule 8 with D1: `scripts/dependencies.mjs` (and `dependencies.py`), `guard:dependencies`, `guard:dependency-age` as its own step of the required check job, `guard:sbom` recording ranges, `guard:workflows` failing an unlocked install, the browser tool locked in `tools/browser/`, Dependabot's 14-day cooldown, and the release steps' hotfix path.

**Deviations:** the browser tool is locked in a synced `tools/browser/` lockfile, not the project's own `package.json`. The guard caught the playbook's own pin on its first run: Playwright 1.65.2 was 5 days old, so the lock holds 1.65.1. This release asks projects to regenerate their SBOM once by hand; `playbook-drift.mjs --apply` does it from now on.

### Step 1, part A6 (2026-12-07)

Rule 10: `guard:test-timeout` (new Node scaffolds' `check` with `--test-timeout`, Python's synced `scripts/run_tests.py`), `guard:quarantine` (the list in the project config, at most five, no guard tests), and the **independent-review** skill's diff-only prompt. W-1 and W-2 made true.

**Deviation:** Node runs each test file in its own process, so a hang fails by its file's name, after the tests before it report. Python names the test itself.

**Part A6's diff-only review** finished after the part merged (#25). Its 10 findings are fixed in a follow-up pull request, each with a test:
- Python's time limit could be swallowed, ignored or dodged in a class fixture or a leftover thread;
- the runner could skip a guard test;
- `check.sh` options broke;
- a quarantine had no cap on its length;
- Node's reader could be fooled by a limit that limited nothing.

### Close-out of Release A (2026-12-07)

- **Built and released** as v3.0.0 (#19 to #27), followed by a consistency sweep (#28).
- **REQ-001 is Partial:** 27 of its 29 criteria are Met. AC-20 and AC-26 wait on [checklist A](verify-by-hand.md#a-adr-0001-the-agent-cant-approve-its-own-gates).
- **Not yet checked by hand:** the rule 7 restore drill and the real-platform database checks are written up as checklists B and C. The ADR stays Accepted until REQ-001 is Done (`guard:adr-trace`), then becomes Implemented, and Verified when the owner reports A to C passed.
- **The record:** [delivery-record.md](delivery-record.md) holds the evidence, the known limits carried forward and two open questions.
- **Phases 2 and 3 haven't started:** ADR-0002 to ADR-0004, then Releases B to D. The plan asks for each ADR within four weeks of Release A.
- **Housekeeping:** the 25 merged branches are still on GitHub. This session's proxy refuses branch deletion, so the owner deletes them.

