# Developer review, round 2: ADR-0001 draft v2 and REQ-001 to REQ-004

**Reviewer:** software developer, round 2 (did not write the ADR, the round-1 report or the resolution). **Read:** the ADR, REQ-001 to REQ-004, `round1-developer.md`, `round1-resolution.md`, and the templates and scripts cited below.

## Verdict: go, with conditions

All 20 round-1 findings are closed. The opt-in table, the docs guard reading `.playbook.json` modes, the old-shape fallback and the guard maps can all be built against the code. I accept the DEV-05 deferral (REQ-002:32 carries the mechanism and its test) and the DEV-08 routing to D7. The revision adds two blocking gaps. First, rule 5 doesn't say how `release-check` reaches the new fingerprint sections. Second, `guard:upgrade` as worded can't run in Check, and it may test the wrong drift script.

## Round-1 findings

| ID | Status | Note |
|---|---|---|
| DEV-01 | Closed | Opt-in table (REQ-001:60-73). Docs guard accepts `sync` pages: buildable, since `.playbook.json` records each file's `mode` (`playbook-drift.mjs:117`). Python timeout through `check.sh` works, because that file is sync (`python-service/files.json`). One residual, the Node CI claim, is DEV-R2-03 |
| DEV-02 | Closed | Old shape passes as "functions only", a mixed pair fails, and the tests are listed (rule 5, AC-8). The new mechanism has its own gap: DEV-R2-01 |
| DEV-03 | Closed | Grammar, `guards` maps and `validate.py` resolution (rule 1, AC-1). Playbook-side IDs: DEV-R2-07 |
| DEV-04 | Closed | Variant accepted: absent `migrationGuardsFrom` skips. Cutoff fixture in AC-7 |
| DEV-05 | Closed (deferral accepted) | Release A ships no AI-adapter files. REQ-002 carries `files.json` merging and the scaffold-every-AI-adapter test |
| DEV-06 | Closed | W-1 to W-12. I checked every line: all match (for example `core/validation.md:57,62`, `security-baseline.md:19,34,35,42,60,62,92`, `release.md:13,26,38`) |
| DEV-07 | Closed | AC-4 states the edition in the header, and the changelog says existing registers keep 2021 IDs |
| DEV-08 | Closed (owner decision D7) | Release-only gate, warn in the check. Parser risk: DEV-R2-04 |
| DEV-09 | Closed | AC-14 and AC-15 |
| DEV-10 | Closed | The range is recorded only under `dependencyGuard`, so the SBOM is unchanged until opt-in |
| DEV-11 | Closed | A synced runner. Its mechanism (for example `signal.alarm` per test) is a build detail |
| DEV-12 | Closed | Rule 3 is family-wide, and REQ-003 P-4 |
| DEV-13 | Closed | REQ-004 P-6 |
| DEV-14 | Closed | REQ-002 P-3 |
| DEV-15 | Closed | REQ-002 P-8 |
| DEV-16 | Closed | W-4 names `0001-security-baseline.md:23,38-39` |
| DEV-E1 | Closed | Rule 13 |
| DEV-E2 | Closed | Rule 3 and §9 |
| DEV-E3 | Closed | §6. The proof has its own gap: DEV-R2-02 |
| DEV-E4 | Closed | Rule 1's maps |

## New findings

### A. Blocking

**DEV-R2-01: Rule 5 has no call path from `release-check` to the new sections.**
- `release-check` reads `health()`'s `schema` (`templates/scripts/release-check.mjs:16-22`).
- `health()` is not shipped: each project writes its own. It isn't in `001_foundation.sql`, and `tech-stack.md:24` only describes it.
- The token check is project-specific too (`release-check.mjs:9`, "compared by digest").
- So applying a synced `db/schema-fingerprint.sql` creates a function that nothing calls. Every existing project then stays on "functions only" until someone edits its own `health()` by hand, and the ADR doesn't say that.
- Ordering: if `migration_ledger` is created by that file, a migration's upsert run on a database that lacks the file fails.

**Condition:** rule 5 and AC-8 name the path. Either:
- the file defines a token-checked RPC that `release-check` calls, falling back to `health().schema` when the RPC returns 404. It must also say where the token digest lives.
- or extending `health()` is an "After upgrading" opt-in, listed in the opt-in table.

They also say what creates the ledger table, and that each upsert is guarded or comes after the file.

**Test:** `release-check` unit tests for: RPC absent, then fallback "functions only" passes; RPC present on one side only fails with the instruction; a migration with an upsert on a database without the ledger.

**DEV-R2-02: `guard:upgrade` can't run where §6 says it does, and may test the wrong drift script.**
- Check checks out with `fetch-depth: 2` (`.github/workflows/check.yml:32`), so there is no tag and no worktree of v2.4.0.
- Only Release fetches full history (`release.yml:40`).
- Real projects run their own copy of the old `scripts/playbook-drift.mjs` with `--playbook <new adapter>` (`core/process/playbook-versions.md:20-21,39`). Rule 3's "runs `--apply` from the working tree" (my round-1 wording) could be built with the new script, which proves nothing about v2.4 projects.

**Condition:** rule 3 and AC-5 say three things:
1. The step runs the scaffolded project's own drift script against the working tree's stack adapter.
2. Check fetches the last release tag.
3. A missing tag fails the step, never skips it.

**Test:** delete the tag locally, and the step fails with a message. A v2.5-only drift change must not be needed for the upgrade to pass.

### B. Should fix

- **DEV-R2-03: "Node through … the synced CI workflow" can't be built.**
  - CI runs the seed `npm run check` (`cloudflare-supabase/templates/github/workflows/ci.yml:58`, `agent-bot/…/ci.yml:47`).
  - Node rejects the flag in `NODE_OPTIONS`. Checked on v22.23.5, the version CI pins: `node: --test-timeout= is not allowed in NODE_OPTIONS`.
  - Fix: drop the CI half from rule 10 and AC-17, so existing Node projects only warn (as REQ-001:69 already says), and mark W-1 "made true for new scaffolds and Python".
- **DEV-R2-04: Rule 9's "a row it can't parse fails" can fail an upgraded project's first Release on formatting alone.**
  - The register is seed. Its template rows carry `{{e.g. …}}`, `YYYY-MM-DD` and bold statuses (`templates/docs/security/risk-register.md:23-24`), and projects edit freely.
  - Fail closed only when the severity is unreadable, or Critical/High with an unreadable status or expiry. Ignore readable Medium and Low rows.
  - The check's warning must name each unparseable row.
  - `guard:upgrade` runs the Release parser on the unmodified v2.4.0 register: it must pass.
- **DEV-R2-05: `guard:secrets` and the new `guard:workflows` assertions aren't in the opt-in table, yet they land on existing projects at `--apply`.**
  - The secret guard is new to agent-bot and python-service. It walks the whole tree except `.git|node_modules|dist|assets` (`baseline.test.mjs:89`), so a Python port would also scan `.venv/`.
  - A sync workflow with a conflicting edit stays old (`pending`, `playbook-drift.mjs:151-153`) while the upgraded `workflows.test` asserts the new shape.
  - Add both to the opt-in table, or say they're on from the upgrade.
  - Make the fixture's edited workflow overlap a line Release A changes, and state the expected result.
- **DEV-R2-06: "Fails only in a scheduled job" has no named job.** No stack's check runs on a schedule. python-service and agent-bot have no Release either. So quarantine expiry (AC-18) and drill age (AC-12) never fail there. Name the job and flag per stack, or say those stacks only warn.

### C. Nice to have

- **DEV-R2-07:** `guard:upgrade`, `guard:trace`, `guard:enforced-by` and `guard:budgets` are playbook-side. Rule 1 resolves every ID "against every stack's map" as a `sync` file. Give `validate.py` a playbook-side registry, so a core line citing `guard:upgrade` doesn't fail.
- **DEV-R2-08:** §9's exit-cost row for rules 4–6 says to leave `migrationGuardsFrom` unset. But `guard:fingerprint` and `guard:ledger` read `health()`'s shape, not that key (REQ-001:65).
