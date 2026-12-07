# Developer review: ADR-0001 and REQ-001 to REQ-004 (branch `adr-0001-sdlc-practices`, commit `d5f0e0b`)

## Verdict: go, with conditions

The diagnosis is accurate: every "said to be enforced, but not" item in §1 checks out against the code (section D). Batching and "make claims true first" is the right order. But D2 promises that Release A is minor, with no hand steps, and the upgrade machinery as it stands can't keep that promise. Seed files never change, new seed files are never applied, the docs guard fails on any new page, and the fingerprint lives in each project's database. Rule 1's validator, and Release B's sandbox config, also need a mechanism that nothing in the ADR provides. There are five blocking gaps. Each needs a mechanism written into REQ-001/REQ-002, plus an automated upgrade test.

## A. Blocking issues

1. **DEV-01: D2's "every new guard defaults to pass" has no mechanism, and the current drift tool breaks it (§2 rules 3–5, §9, D2).**
   - `playbook-drift.mjs --apply` writes only `upgrade/new/missing/merges cleanly` rows. A new seed file is reported as "new seed (optional)" and never written (`adapters/stack/cloudflare-supabase/templates/scripts/playbook-drift.mjs:99,111`).
   - The files the new guards depend on are all seed, so they never change on upgrade (`files.json`): `package.json` (which holds the `check` command, `templates/package.json:10`), `tests/playbook.config.mjs`, `docs/security/risk-register.md` and `docs/README.md`.
   - The docs guard fails when a page in `docs/` isn't listed in `docs/README.md` (`templates/tests/docs.test.mjs:117-124`). A new synced backup runbook (AC-5) therefore fails the first check after `--apply`.
   - AC-8's per-test timeout can't reach Node projects, because `check` is in the seed `package.json`.

   **Condition:**
   - Add a table to REQ-001: guard | file it reads | behaviour when the file or config key is absent.
   - Make "absent = pass, or count only from a starting point recorded in `.playbook.json` by `--apply`" the rule.
   - Either have `--apply` add new synced doc pages to `docs/README.md`, or have the docs guard accept pages listed as `sync` in `.playbook.json`.
   - Move the test-runner flags into a synced script that `check` already calls.
   - **Test:** a selftest step, not just the release PR's hand step. For each stack, scaffold from `git worktree` of tag `v2.4.0`, then run `--apply` from the working tree, then run the check, which must pass. Break it once by removing a default.

2. **DEV-02: The full fingerprint and the migration ledger need a database migration, which is a hand step (rule 3, REQ-001 AC-4).** The fingerprint is computed by a function in each project's own database (`templates/scripts/release-check.mjs:7-8`), and the check reads `j.schema.fingerprint` (`:20`). To cover tables, row-level security, policies, grants and extensions, and to add a ledger, every project has to write and apply a migration on staging and on production. Until it does, Release fails. That makes the change major under `AGENTS.md` rule 1, unless the change is made backward-compatible.
   **Condition:**
   - The new `release-check.mjs` compares the new fields only when both databases return them. Otherwise it falls back to the function-only fingerprint and prints a warning.
   - The new migration ships as an "After upgrading" step that is recommended, not required.
   - **Test:** a `release-check` unit test with a stubbed old-shape response (passes with the warning), a mismatched new-shape response (fails), and a ledger behind the repo (fails).

3. **DEV-03: Rule 1's validator can't be built as specified (REQ-001 AC-1).**
   - "Enforced by" appears in three forms: a table column (`core/security/security-baseline.md:11` and 6 more tables), a `## Enforced by` section (8 files, for example `core/engineering/api-design.md:17`), and inline bold text (`core/process/decisions-and-reviews.md:54`).
   - The values are free prose, for example "ruleset" (#14), "A scheduled job per table" (#30) and "The staging runbook" (#32), listed by the awk pass over `security-baseline.md`.
   - Core names Node file names (`baseline.test.mjs`), while the Python stack ships `test_*.py`. No file records which logical guard ships in which stack.

   **Condition:**
   - Add a guard registry to each `adapters/stack/*/adapter.json`, mapping a logical name to a file (for example `"baseline": "tests/baseline.test.mjs"`).
   - Define a grammar for "Enforced by": backticked logical guard names, `(stack: <name>)` or `review`. Prose is allowed only after those.
   - `validate.py` resolves each name against every stack's registry.
   - **Test:** a fixture core file that cites an unregistered guard fails, and a registered one passes. Break it once on purpose.

4. **DEV-04: The migration and row-level-security guards would fail on migrations already in a project (REQ-001 AC-3, AC-4).** Old migrations that drop or rename without a `-- contract:` header, or that turn on row-level security in a later file, fail on first run. The playbook already solves this for the docs guard: it applies only "for ADRs from the project's starting number on" (`core/process/decisions-and-reviews.md:54`).
   **Condition:**
   - Both guards apply from a `migrationsFrom` number. `--apply` records it as the next migration number at upgrade time, and a fresh scaffold uses `001`.
   - **Test:** a fixture migration history with a bare `drop column` below the starting number passes. The same drop above it fails.

5. **DEV-05: Release B's sandbox config has nowhere to ship from (rule 6, REQ-002 AC-1, D4).** AI adapters contain only `README.md` and `skills/` (`ls adapters/ai/*/`). Projects get files only from the stack's `files.json`, through `filesFor` in drift. `adapter.json` records `"ai": "claude"` but nothing reads templates by AI adapter (`adapters/stack/cloudflare-supabase/adapter.json:5`). The `generic` adapter has no config format at all (`adapters/ai/generic/README.md`). REQ-002 doesn't scope this scaffold and drift work.
   **Condition:**
   - Add an AC to REQ-002: scaffold and drift merge `adapters/ai/<ai>/files.json` by the `adapters.ai` value in `.playbook.json`.
   - The `generic` adapter is exempt (`(ai: generic)` in rule 1's grammar).
   - **Test:** a selftest scaffold with `ai=claude` gets the config and drift reports it current. One with `ai=generic` passes without it.

## B. Should fix

6. **DEV-06: AC-2 can't be checked from the repository.** "The eight wrong or outdated claims in the synthesis" points to an outside document (§14). Only seven are listed in §1, and three of those are standards citations. List each of the eight in REQ-001 with its file:line.
7. **DEV-07: Moving to OWASP Top 10:2025 is a renumbering, not a text replace (rule 2).** The 2025 edition reorders the categories: [A04:2025 is Cryptographic Failures and A06:2025 is Insecure Design](https://top10.owasp.org/2025/0x00_2025-Introduction/). The risk-register template tags a flooding risk "A04", meaning 2021's Insecure Design (`templates/docs/security/risk-register.md:22`). The selftest grep for "OWASP Top 10 (2021)" would pass while that row's category ID silently changes meaning. Seeded registers in existing projects keep 2021 IDs either way. Either state the edition in the column header, or add a mapping note to "After upgrading".
8. **DEV-08: AC-7 makes the rule stricter than the baseline.** Rule 23 says an open Critical or High "blocks Release" (`core/security/security-baseline.md:62`). AC-7 makes it fail the check on every pull request, which includes the existing projects that have an open High on upgrade (against D2). The parser also has to handle the template's `YYYY-MM-DD` placeholders and its bolded statuses (`risk-register.md:21-22`), and decide whether *Verify* counts as open. Keep it to Release, or say so as an amendment.
9. **DEV-09: AC-6 rests on a table projects don't have, and on data the offline check can't see.**
   - `tech-stack.md` exists only in the playbook's adapters (`adapters/stack/*/tech-stack.md`). No project template has one.
   - D1's minimum age needs each package's publish date from the registry, so a hermetic check can't test it.
   - Fix: say where each part runs. The tech-stack table becomes a project seed, absent means pass. The minimum age is checked by the dependency bot's cooldown plus a networked CI step.
10. **DEV-10: The SBOM fix breaks the SBOM guard on upgrade.** `sbom.mjs:40` strips `^~`, and the guard fails when the committed SBOM differs from a fresh one (`templates/tests/sbom.test.mjs:13`). Any project with a range gets a red check after `--apply`. Put "regenerate the SBOM" in the release notes, or treat a range as an exception that expires.
11. **DEV-11: Python has no per-test timeout to switch on (AC-8).** `check.sh` runs `unittest` (`templates/scripts/check.sh:5`), which has no timeout option. `core/validation.md:62` names a plugin for a different runner. Specify the mechanism, for example a base `TestCase` that uses an alarm.
12. **DEV-12: Release C's fetch-timeout guard (REQ-003 AC-4) would fail shipped code.** Fetches without a timeout are in the seed files `src/bot.mjs:34,38` and `scripts/health.mjs:25,36,48`, and in the synced `scripts/release-check.mjs:16`. Releases B to D are labelled minor (§2 diagram) but don't get D2's default-pass rule. Extend D2 to all four releases.
13. **DEV-13: REQ-004 AC-6's time budgets contradict "No wall-clock budgets that depend on the runner's speed"** (`core/validation.md`, "Writing a new guard test"). Make it a recorded measure, not a failing check, or amend that rule.

## C. Nice to have

14. **DEV-14:** REQ-001 AC-9 has the PR body "say so" when a test is removed, but nothing checks the body until REQ-002 AC-3. Move that clause to REQ-002.
15. **DEV-15:** REQ-002 AC-8 has adapters "verify before installing". Installation is manual ("Re-add the changed skills in Claude", `AGENTS.md`), so the proof can only be a documented hand check. Say so.
16. **DEV-16:** AC-1 covers only `core/`. The seeded ADR template repeats the dead `security.test` and `site.test` references (`templates/docs/adr/0001-security-baseline.md:23,38-39`). Include adapter templates in the scope.

## D. What's good and should stay

- Every §1 "not enforced" claim is correct:
  - the secret guard ships only in `cloudflare-supabase/templates/tests/baseline.test.mjs:87`;
  - no stack ships `security.test` or `site.test`;
  - `release.yml` never reads the register;
  - no stack has a timeout or a quarantine list (`package.json:8-10`, `check.sh:5`);
  - no stack has a layer guard;
  - `supply-chain.md:18` claims an SRI check that `baseline.test.mjs` doesn't make;
  - `staging-environment.md:33` claims Health calls staging, but neither `health.mjs` nor `health.yml` mentions staging.
- Release A first: rolling back and restoring data before agent features.
- Rule 10: each guard ships with a known-bad input and is broken once on purpose, which matches `core/validation.md` "Writing a new guard test".
- Option D rejected: a rule plus a guard in an existing standard, not more skills.
- The §4 threat table names a test for each mitigation.
- `./scripts/selftest.sh --quick` passes on this branch.

## E. Claims in the design that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| Rule 9, and §11 row 9: batched releases are "Enforced by the selftest's changelog check" | The selftest checks only that `## Unreleased` comes before `## vX.Y.Z`. Upgrading a project from the previous release is a hand step | `scripts/selftest.sh:17-21`, `core/process/playbook-versions.md:48` |
| §9: "Each new guard has a default that keeps existing projects passing" | No mechanism exists. Seed files don't change on upgrade, new seed files aren't applied, and the docs guard fails on new pages | `playbook-drift.mjs:99,111`, `docs.test.mjs:117-124` |
| §6: a release "is upgraded on a project scaffolded from the release before it, before it merges" | True only as a manual step in the release PR. No automated test exists | `AGENTS.md` "Releasing", step 4 |
| Rule 1: "names a check that ships, in every stack it claims" | Core rules name no stacks, and nothing maps a guard to a stack | `core/security/security-baseline.md:11-37` |
