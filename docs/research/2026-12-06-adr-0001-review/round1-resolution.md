# ADR-0001 review, round 1: resolution

**Resolver:** a separate session on the strongest model, neither author nor reviewer (adr-review step 5), 2026-12-06.
**Input:** draft v1 (`draft-v1.md`, kept unchanged) and the five round-1 reports. **Output:** draft v2 in place at `docs/adr/0001-sdlc-practices-from-five-role-review.md`, and REQ-001 to REQ-004 revised to match.

## Summary

91 findings: 67 numbered (24 blocking, 31 should fix, 12 nice to have) and 24 rows of section E. E rows have IDs here as `<ROLE>-E<n>`, in the order of each report's table.

| Outcome | Count |
|---|---|
| Accepted | 87 |
| Rejected | 0 |
| Owner decision | 4 (DEV-08 → D7; SRE-01 → D8; SEC-01, SEC-02 → D9) |

Where an accepted finding offered options, or was accepted with a different mechanism, the row says which, so the reviewer can contest it. Findings about Releases B to D are accepted by carrying them into REQ-002 to REQ-004 as findings the later ADR must answer (ADR-0001 rule 15); the reviewer can contest that deferral, and a blocking one stays open until its reviewer agrees.

**Main changes to the ADR:**
1. **Scope (ARCH-08):** ADR-0001 now decides Release A in full (rules 1 to 14). Rule 15 names ADR-0002, ADR-0003 and ADR-0004 for Releases B, C and D, each depending on A only, with REQ-002 to REQ-004 holding their scope (one provisional criterion per practice) and the carried findings. D4 to D6 move to those ADRs. Every BP-01 to BP-34 still has a home; BP-23 moves to A.
2. **D2 made meetable (rule 3):** every new guard is inert until the project opts in, new scaffolds turn everything on, what must change in a seed file ships as a sync file it already runs, the docs guard accepts synced pages, and a new selftest step upgrades a realistic project from the last release tag with no edit by hand.
3. **Rule 1 made buildable:** guard IDs in `core/` (no stack names, which fail the tool-free check), a `guards` map in each `adapter.json`, and `validate.py` resolving them.
4. **Data safety redesigned with the database and SRE reviewers' mechanisms:** a playbook-owned fingerprint file with keyed sections and an old-shape fallback; a ledger compared with the released commit, not `main`; a contract header that names its expand migration and release; a full flagged-statement list; an RLS guard with no policies; an encrypted, monitored dump; Health that can't fail silently; all from a recorded migration cutoff.
5. **Security gates hardened:** the risk-register gate runs in the no-secrets job, reads `main`'s register, treats *Verify* as open, and fails closed; the dependency guard is split into an offline part and a CI-only age job (a new host, now in §4); control files and the agent's own identity move into Release A (D9); the threat model gains the bot key, tokens, the gates themselves, the dump and goal hijack.
6. **Also:** dated guards warn first and fail only in the scheduled job and at Release; one §11 row per rule and one practice per criterion; a closed list of wrong claims (W-1 to W-12) with file and line; an exit-cost table; a rollback runbook for a playbook release; a time box for the later ADRs.

**New owner decisions:** D7 (does the risk-register gate apply to existing projects from the upgrade on), D8 (may a rollback pass the risk gate), D9 (how the code-host controls reach existing projects, given D2).

## Developer

| ID | Severity | Outcome | Where in the ADR / why |
|---|---|---|---|
| DEV-01 | Blocking | Accepted (with ARCH-04, DB-02, SRE-07) | §2 rule 3; REQ-001 AC-5, AC-6 and the opt-in table. Of the offered options: the docs guard accepts pages `.playbook.json` lists as `sync` (rather than `--apply` editing the seed docs index); test-runner flags move into sync files (Python's synced runner; Node's synced CI workflow plus new scaffolds' `check`, with a warning naming the one-line opt-in for an existing `check`, since the Node `check` is in a seed file and can't be reached otherwise). The upgrade test is a selftest step from a worktree of the last tag, broken once |
| DEV-02 | Blocking | Accepted (with SRE-02, DB-01) | §2 rule 5; REQ-001 AC-8. Old-shape pair passes with "functions only"; mixed pair fails with the instruction; the fingerprint file is `sync` and applied by apply-migration, so nothing must be applied by hand for the check to pass |
| DEV-03 | Blocking | Accepted (with ARCH-01, ARCH-02) | §2 rule 1 and the guard-ID paragraph; REQ-001 AC-1. Grammar: backticked guard IDs or `review`, prose after; no `(stack: …)` form (ARCH-01) |
| DEV-04 | Blocking | Accepted, variant | §2 rules 4–6, `migrationGuardsFrom`. Variant: `--apply` doesn't record it, because the project config is a seed file `--apply` never writes; absent means skipped with the key named (DB-02's form), new scaffolds use `2`. Cutoff fixture in REQ-001 AC-7 |
| DEV-05 | Blocking | Accepted (with ARCH-05) | Carried to REQ-002 (carried findings, P-1): AI adapters ship files through `adapters/ai/<id>/files.json`, merged by the shared engine by the AI adapter in `.playbook.json`; the generic adapter is exempt and relies on rule 11's code-host controls. Release B no longer shares this ADR (ARCH-08) |
| DEV-06 | Should fix | Accepted | REQ-001 "Wrong claims" W-1 to W-12 with file and line; §2 rule 2 says the list replaces the synthesis reference |
| DEV-07 | Should fix | Accepted | §2 rule 2; REQ-001 AC-4: the edition is stated with every category ID and in the register template's column header; the changelog says existing registers keep 2021 IDs until retagged |
| DEV-08 | Should fix | Owner decision (D7) | The Release-only part is accepted: §2 rule 9 runs the gate at Release and only warns in the check; the parser handles the existing format; *Verify* is open. Whether an upgraded project with an open High is blocked at its next Release is D7, recommended (a) |
| DEV-09 | Should fix | Accepted | §2 rule 8; REQ-001 AC-14 (tech-stack table becomes a seed file, absent = skipped) and AC-15 (minimum age only in a networked CI job) |
| DEV-10 | Should fix | Accepted, variant | §2 rule 8: the SBOM records a range as a range only once the project opts in (`dependencyGuard`), so the SBOM guard doesn't turn red on upgrade |
| DEV-11 | Should fix | Accepted | §2 rule 10; REQ-001 AC-17: a synced Python runner that `check.sh` calls sets a per-test limit |
| DEV-12 | Should fix | Accepted | §2 rule 3 now applies to every later release; REQ-003 P-4 says the fetch-timeout guard reads its opt-in because of the seed fetches |
| DEV-13 | Should fix | Accepted | REQ-004 P-6: durations are a recorded measure, not a failing check |
| DEV-14 | Nice to have | Accepted | The PR-body clause moved to REQ-002 P-3; REQ-001 AC-19 keeps only the prompt |
| DEV-15 | Nice to have | Accepted | REQ-002 P-8: a documented verify step the owner runs, a check by hand |
| DEV-16 | Nice to have | Accepted | §2 rule 1 covers seeded adapter templates; REQ-001 W-4 names the seeded security ADR's lines |
| DEV-E1 | Wrong claim | Accepted (with ARCH-E1) | §2 rule 13 no longer claims the changelog check proves the upgrade; `guard:upgrade` (rule 3) does |
| DEV-E2 | Wrong claim | Accepted (with ARCH-E5, SRE-E3) | §2 rule 3 is the mechanism; §9's first consequence rewritten |
| DEV-E3 | Wrong claim | Accepted | §6 "Upgrading" now names `guard:upgrade`, which runs in every selftest |
| DEV-E4 | Wrong claim | Accepted (with ARCH-E2) | §2 rule 1: the `guards` maps record which guard ships in which stack |

## Security

| ID | Severity | Outcome | Where in the ADR / why |
|---|---|---|---|
| SEC-01 | Blocking | Owner decision (D9) | §2 rule 11 is drafted to D9's recommended option (a): control files listed per stack, CODEOWNERS on every profile for new scaffolds, `guard:control-files` (fails once opted in, warns until then), the no-secrets job summary. Making it required on existing projects would be a hand step on the code host, against D2, so the owner chooses |
| SEC-02 | Blocking | Owner decision (D9) | §2 rule 11's `new-project` checklist (own identity, required approval the agent can't give, no production secrets) moves into Release A; the hand check is in §10 and will be dated in §16; §4 rewritten to say the sandbox waits for ADR-0002. Same D2 conflict as SEC-01 |
| SEC-03 | Blocking | Accepted | §2 rule 9; REQ-001 AC-16 with all five fixtures, and SEC-1 (fails closed). The rollback case is D8 |
| SEC-04 | Blocking | Accepted | §2 rule 8 split into an offline guard and a CI-only job that fails closed; unlocked installs in synced workflows fail `guard:workflows`; §4 names the registry host |
| SEC-05 | Should fix | Accepted | §4: rows for the gates themselves, the agent's identity, the bot key and tokens, the dump, and goal hijack (ASI01), each with a mitigation and its guard; the `.skill` row's test is carried to REQ-002 P-8 |
| SEC-06 | Should fix | Accepted | Carried to REQ-002 P-1 and Q-1 (draft v1's D4, moved because only Release B needs it): the config path is a control file; the generic adapter relies on the code-host controls |
| SEC-07 | Should fix | Accepted | Carried to REQ-002 P-8 (read-only build, separate attesting publish job, immutable releases, documented verify step) |
| SEC-08 | Should fix | Accepted | Carried to REQ-002 P-7, which must land before provenance adds `id-token: write` (P-8) |
| SEC-09 | Should fix | Accepted | §2 rule 10 (security and workflow guards can't be quarantined) and rule 6 (`disable`, `no force`, any policy off the allowlist fail); REQ-001 AC-10, AC-18 |
| SEC-10 | Should fix | Accepted | Carried to REQ-002 P-3 (`env` or API, `edited` trigger, tier from paths, body as attestation) |
| SEC-11 | Nice to have | Accepted | §2 rule 9 and REQ-001 AC-16: the `pick` checkout sets `persist-credentials: false` in the same work |
| SEC-12 | Nice to have | Accepted | REQ-001 W-3 and AC-2: baseline rule 13 cites `guard:secrets` |
| SEC-E1 | Wrong claim | Accepted | §4's first paragraph now says what Release A closes and that the sandbox waits for ADR-0002, with rule 11 as the interim control |
| SEC-E2 | Wrong claim | Accepted (with DB-E2) | §4 names the registry host, the dump's password and the offline key; REQ-001 SEC-2 |
| SEC-E3 | Wrong claim | Accepted | §2 rule 14 cites "Writing a new guard test" for the inputs and "Mutate once" for breaking it |
| SEC-E4 | Wrong claim | Accepted | REQ-002 P-8: a verify step the owner runs, documented in the Claude adapter |
| SEC-E5 | Wrong claim | Accepted | §2 rule 11: "no merge" comes from the code host; REQ-002 P-1 drops it from the config |

## SRE

| ID | Severity | Outcome | Where in the ADR / why |
|---|---|---|---|
| SRE-01 | Blocking | Owner decision (D8) | The ledger half is accepted: §2 rule 5 compares the ledger with the released commit's migrations and fails only when production lacks one of them (ahead fails only for a contract migration, DB-04). Skipping the risk gate on rollback weakens a security gate, so it is D8, recommended (a): an owner-only `rollback` input for an ancestor of the last release tag, the skip recorded |
| SRE-02 | Blocking | Accepted (with DEV-02, DB-01) | §2 rule 5: option one (a shipped fingerprint, v1 and v2 accepted and named, a mixed pair fails), not a major release |
| SRE-03 | Blocking | Accepted | §2 rule 4: the header names a release; Release refuses until production is at least one release past it; guards from `migrationGuardsFrom`; REQ-001 AC-7 |
| SRE-04 | Blocking | Accepted | §2 rule 7: the dump records its time, Health opens an issue after 26 hours, the drill records the measured restore time; REQ-001 AC-11, AC-13 |
| SRE-05 | Blocking | Accepted, variant | §2 rule 7 and REQ-001 AC-13, W-11. Variant: `health.mjs` stays a seed file (making it sync would conflict on every project that edited it); the synced Health workflow carries `if: always()` and a step limit below the job's, so a hang opens an issue on existing projects; new scaffolds' script also times out each fetch. Nothing here needs a hand edit, so the release stays minor |
| SRE-06 | Should fix | Accepted | §2 rule 12 (warn 14 days ahead; fail only in the scheduled job and at Release); the existing exception-expiry failure is unchanged, so no current gate is weakened; REQ-001 AC-21 |
| SRE-07 | Should fix | Accepted | §2 rule 3's upgrade fixture: dropped column, RLS in a later file, an edited sync workflow, an open High, an exception |
| SRE-08 | Should fix | Accepted | §2 rule 13, §6 "Rolling back an upgrade", REQ-001 AC-22 |
| SRE-09 | Should fix | Accepted | §10 gains a "Start by" column: later ADRs within four weeks of Release A, flagged by the status report. B, C and D now depend on A only (ARCH-06), so a slip in B no longer holds C back and the "move ahead" rule isn't needed |
| SRE-10 | Should fix | Accepted | Drill time limit: §2 rule 7, REQ-001 AC-11. Mutation testing's job limit with "did not run": carried to REQ-002 P-6 (a hard limit, not a wall-clock budget, so no conflict with `core/validation.md:85`) |
| SRE-11 | Nice to have | Accepted (with ARCH-14) | §2 rule 13, §9, §10 phase 1, REQ-001 AC-22 |
| SRE-12 | Nice to have | Accepted | REQ-002 P-8: v2.4 and v2.5 `.skill` files stay installable without provenance |
| SRE-13 | Nice to have | Accepted | REQ-003 P-6: the watch period ends early on the production smoke issue or the Health issue |
| SRE-E1 | Wrong claim | Accepted (with ARCH-E4) | §6 separates not upgrading from rolling back an upgrade |
| SRE-E2 | Wrong claim | Accepted | REQ-001 W-10 (`allow_older_data`): shipped or removed from both texts |
| SRE-E3 | Wrong claim | Accepted | §2 rule 5: the fingerprint ships as a sync file |
| SRE-E4 | Wrong claim | Accepted | §2 rule 7 reaches existing projects through the synced workflow; the rest (Python Health) is REQ-003 P-2 |
| SRE-E5 | Wrong claim | Accepted (with DB-E5) | §2 rule 5: `git ls-tree $SHA`, not `main`; REQ-001 AC-9 |

## Database

| ID | Severity | Outcome | Where in the ADR / why |
|---|---|---|---|
| DB-01 | Blocking | Accepted (with DEV-02, SRE-02) | §2 rule 5: `db/schema-fingerprint.sql`, sync, idempotent, outside the numbered sequence, keyed sections, warns by name on a missing section; REQ-001 AC-8. §1 corrected (no stack ships the fingerprint) |
| DB-02 | Blocking | Accepted (with DEV-01, DEV-04) | §2 rules 3 and 4: `migrationGuardsFrom` in the seed config, absent = skipped with the key named, scaffold `2`; the upgrade fixture's history passes |
| DB-03 | Blocking | Accepted | §2 rule 4's flagged list (function drop and signature change, revoke from the public roles, `set not null`, `not null` without default, `add constraint`, `truncate`, `cascade`, `execute` DDL); "narrows a type" dropped in favour of flagging every `alter column … type`; raw-text header; dollar bodies removed; same-file drop-then-create exempt except signature changes; REQ-001 AC-7's twelve fixtures |
| DB-04 | Blocking | Accepted | §2 rule 5: the `migration_ledger` table, the upsert in each migration from the cutoff, behind/ahead/contract logic, warning without a ledger; REQ-001 AC-9 |
| DB-05 | Blocking | Accepted | §2 rule 7 (schema, data and roles; encrypted on the runner; offline key; one private store with retention; password as an identity; expiring exception; drill into a throwaway database); §4 and §5 rewritten; REQ-001 AC-11 |
| DB-06 | Should fix | Accepted | §2 rule 5 (`regprocedure` key and order, `coalesce` on grants); REQ-001 W-12 and AC-8 (a default-grant function counted, on local Postgres) |
| DB-07 | Should fix | Accepted | §2 rule 5: `public` only, extension names only, columns by name, RLS on and forced, table grants, policy count |
| DB-08 | Should fix | Accepted | §2 rule 6: `… as`, `… partition of`, quoted or qualified names, `create policy` fails; baseline rule 3 cites `guard:rls` |
| DB-09 | Should fix | Accepted | §2 rule 4: undoing a contract takes a restore; the backup check comes first; REQ-001 AC-7 |
| DB-10 | Should fix | Accepted | §2 rule 7 (`productionData`, absent = skipped; the free-plan RPO of up to 24 hours); REQ-001 AC-12 |
| DB-11 | Nice to have | Accepted | §2 rule 4: `-- contract: <NNN> after v<release>`; the number must exist and be lower |
| DB-12 | Nice to have | Accepted | REQ-001 AC-8: one file filter and one function pattern |
| DB-E1 | Wrong claim | Accepted | §1 now says no stack ships the fingerprint and the formula drops default-grant functions |
| DB-E2 | Wrong claim | Accepted (with SEC-E2) | §4 |
| DB-E3 | Wrong claim | Accepted | §5 rewritten |
| DB-E4 | Wrong claim | Accepted | §2 rule 4 no longer claims to detect narrowing |
| DB-E5 | Wrong claim | Accepted (with SRE-E5) | §2 rule 5 |

## Architect

| ID | Severity | Outcome | Where in the ADR / why |
|---|---|---|---|
| ARCH-01 | Blocking | Accepted (with DEV-03) | §2 rule 1: guard IDs only in `core/`; stack applicability through the `guards` maps (`null` with a reason); REQ-001 AC-1's fixture with `(stack: cloudflare-supabase)` fails |
| ARCH-02 | Blocking | Accepted (with DEV-03) | §2 rule 1: the `guards` map, in the schema; `validate.py` checks each file is `sync` in `files.json`; REQ-001 AC-1's removal fixture |
| ARCH-03 | Blocking | Accepted | §1 "What has to stay true" adds the budgets, with the measured figures (reproduced by the resolver: 299, 295, 286, 189); §2 rule 15 (new standard files, replace lines only); REQ-001 AC-23; REQ-004 P-1, P-2 and REQ-003 P-5 name the new files |
| ARCH-04 | Blocking | Accepted (with DEV-01) | §2 rule 3, family-wide, as the way D2 is met; REQ-002 to REQ-004 AC-1 require it of each later ADR; the upgrade test is automated (`guard:upgrade`) |
| ARCH-05 | Blocking | Accepted (with DEV-05) | Carried to REQ-002 (carried findings and P-1) with the mechanism named; the Release A agent controls that need no file distribution are in rule 11 |
| ARCH-06 | Should fix | Accepted | §2 diagram (B, C, D each from A); §10 phase 3 "in any order"; a "Depends on" line in each requirement |
| ARCH-07 | Should fix | Accepted | Every rule 1 to 15 names guard IDs or `review`; for B to D, REQ-002 to REQ-004 AC-1 require it |
| ARCH-08 | Should fix | Accepted | §2 intro and rule 15; §3 option C2; §13 D4 to D6 moved to REQ-002 to REQ-004 as Q-1 |
| ARCH-09 | Should fix | Accepted | §11 one row per rule; REQ-001 one practice per criterion; REQ-004 unbundles BP-17, BP-27 and BP-34; REQ-001 AC-24 (`guard:trace` on this repository's `docs/`) |
| ARCH-10 | Should fix | Accepted | BP-23 in Release A only (§2 rule 2, §10, REQ-001 AC-4); removed from REQ-004 |
| ARCH-11 | Should fix | Accepted | §8: DORA measures after Release D (ADR-0004) |
| ARCH-12 | Should fix | Accepted | §9 exit-cost table for rules 1 to 15; REQ-002 to REQ-004 AC-1 require it of the later ADRs |
| ARCH-13 | Nice to have | Accepted | §2 rule 8: the cooldown is CI-adapter text; REQ-001 "Why" says where text lives |
| ARCH-14 | Nice to have | Accepted (with SRE-11) | §10 phase 1 and §9 |
| ARCH-E1 | Wrong claim | Accepted (with DEV-E1) | §2 rule 13 |
| ARCH-E2 | Wrong claim | Accepted (with ARCH-01) | §2 rule 1 |
| ARCH-E3 | Wrong claim | Accepted | §1 says AI adapters can't ship files; carried to REQ-002 |
| ARCH-E4 | Wrong claim | Accepted (with SRE-E1) | §6 |
| ARCH-E5 | Wrong claim | Accepted (with DEV-E2) | §2 rule 3 |

## Checks run

- The trace check (`trace_problems`) on `docs/adr` and `docs/requirements`, as Proposed and with the status set to Accepted: no problems either way.
- `./scripts/selftest.sh --quick`: passes.
- Every practice BP-01 to BP-34 has a home: Release A (ADR-0001 rules 1 to 14: BP-08, 13, 18, 19, 23, 24, 25, 28, and the code-host half of BP-07), REQ-002 (BP-01, 07, 09, 10, 11, 14, 20, 21), REQ-003 (BP-22, 26, 29, 30, 31, 32, 33), REQ-004 (BP-02, 03, 04, 05, 06, 12, 15, 16, 17, 27, 34).
