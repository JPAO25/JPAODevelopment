# Database review, round 2: ADR-0001 draft v2 and REQ-001 (branch `adr-0001-sdlc-practices`, commit `81fa934`)

## Verdict: go, with conditions

The resolution takes almost every round-1 condition word for word. Three conditions still have gaps, and the revision adds two blocking issues. (1) Nothing connects the shipped fingerprint to `health()`, so either the fingerprint stays inert or connecting it is a hand step. (2) The contract-timing check runs at Release, after the contract migration is already on production. The other findings are design text; no code has changed yet (`git log`: `81fa934` touches docs only). Each condition below is small and can go into REQ-001 before acceptance.

Evidence: the ADR and REQ-001 as revised, `round1-resolution.md:102-118`, the adapter templates, and a throwaway Postgres 16 cluster (`/usr/lib/postgresql/16`). The cluster was stopped and its directory removed.

## Round-1 findings

| ID | Status | Note |
|---|---|---|
| DB-01 | **Still open** | The sync file, its sections and the old/mixed fallback are in (ADR:99-102, AC-8). `release-check` reads only `health()`'s `schema` key (`release-check.mjs:16-22`), and `health()` is written by each project. No template defines it (`001_foundation.sql` has none; `new-project.md:73` is a hand step). So the new sections reach Release only after the project edits `health()` by hand. Until then the check passes as "functions only" forever. See DB-R2-01. |
| DB-02 | Closed | `migrationGuardsFrom`: absent means skipped and the key is named; scaffolds use `2` (ADR:95; AC-7's cutoff fixture; the upgrade fixture at ADR:89). |
| DB-03 | **Still open** | (a) **Regression:** the original AC-3 flagged "drops, renames" (`d5f0e0b` REQ-001:17). The new list flags only "a drop of a function or column" (ADR:92), so `drop table`, `drop view`, `drop type`, `rename to` and `rename column` pass without a header. (b) "`revoke` from the public roles" flags `001_foundation.sql:18-19,33-34`, the revoke that baseline rule 1 requires in the same file (`baseline.test.mjs:30`). That contradicts AC-7's "`001_foundation.sql` passing". **Close by:** flag every `drop` and `rename`, except a drop followed by a create of the same object in the same file. Also exempt a revoke on an object created in the same file. Add fixtures for `drop table`, `alter table … rename column`, and a new function plus its revoke (must pass). |
| DB-04 | **Still open** | `ls-tree $SHA`, behind/ahead/contract and the warning are all in (ADR:103, AC-9). Three gaps remain. (a) "Behind fails" against `git ls-tree $SHA` counts every file from `001`. The ledger holds only rows from the cutoff on, so every project with `migrationGuardsFrom > 1` would always fail. Compare only files at or above the cutoff, read from `$SHA`'s config. (b) Nothing says where `migration_ledger` is created. Reproduced: an upsert before the table exists fails with `ERROR: relation "public.migration_ledger" does not exist`. State that `db/schema-fingerprint.sql` creates it, and that it is applied before any numbered migration. (c) The `ledger` section is also compared between the two databases (ADR:102). It must hash `n` and `file` only, because `applied_at` always differs. Add tests for each. |
| DB-05 | Closed | ADR:109, §4:168, §5:183, AC-11. One new gap: DB-R2-05. |
| DB-06 | Closed | ADR:100; AC-8 counts a function with default grants on local Postgres. |
| DB-07 | Closed | ADR:100. |
| DB-08 | Closed | ADR:106, AC-10. One new gap: DB-R2-04. |
| DB-09 | Closed | ADR:94, AC-7. |
| DB-10 | Closed | ADR:108,112; AC-12. |
| DB-11 | Closed | ADR:91, AC-7. |
| DB-12 | Closed | AC-8's last clause. |
| DB-E1 | Closed | ADR:33. |
| DB-E2 | Closed | ADR:168. |
| DB-E3 | Closed | ADR:183. |
| DB-E4 | Closed | ADR:92 flags every `alter column … type`. |
| DB-E5 | Closed | ADR:103; AC-9 has `guard:workflows` check that `release-check` gets the SHA (today it runs from `main`, `release.yml:134-146`). |

## New findings

### A. Blocking

1. **DB-R2-01: The shipped fingerprint has no path to Release.** `release-check` gets the fingerprint only through `health(p_token)` (`release-check.mjs:16-22`). Only the project writes `health()`, and it calls its own fingerprint function (`release-check.mjs:7-9`). A sync `db/schema-fingerprint.sql` changes nothing until someone edits `health()`, which is a hand step under D2. The old-shape fallback then passes, so `guard:fingerprint` and `guard:ledger` never run on an upgraded project.
   **Condition:** `db/schema-fingerprint.sql` also defines a token-checked RPC that `release-check` calls directly, reusing the digest `health()` already checks. A project's `health()` then needs no change. Alternatively, rule 3's opt-in table must list "point `health()` at `playbook_schema()`" as an opt-in, with new scaffolds shipping a `health()` that already calls it. **Test:** the `release-check` stub test hits the new RPC. `guard:upgrade`'s fixture project reports the full shape after `--apply` plus applying the sync file, with no hand edit, or the opt-in row names the edit.

2. **DB-R2-02: The contract-timing check runs after the contract is applied.** Rule 4 has Release refuse a contract migration while the last tag is too recent (ADR:93; AC-7 "`release-check` refuses"). Migrations are applied to production by hand *before* Release runs (`templates/AGENTS.md:20`). When the check fails, the destructive change is already live under the old code, and the only way back is a restore.
   **Condition:** run the same check (the header's release against the newest `v*` tag) in the check of the pull request that adds the migration, and as the first step of the **apply-migration** procedure for production. Release keeps it as a backstop. **Test:** a fixture tag list where the header names the current release, so the contract is too early, fails `guard:migration-contract`. The apply-migration runbook names the step.

### B. Should fix

3. **DB-R2-03: The sync SQL file is outside every guard.** The baseline guard scans only `^\d{3,}_` files (`baseline.test.mjs:17`), so `db/schema-fingerprint.sql` is never checked for revoking its security-definer function. `guard:rls` does not see the ledger table either. Scan it, or add a dedicated test: it revokes from `anon` and `authenticated`, enables RLS on `migration_ledger`, and runs twice cleanly.
4. **DB-R2-04: Views get around "RLS and no policies".** Reproduced: a table with RLS and no policies returned 0 rows to `anon`. A plain view over it returned 1, and a materialized view returned 1. A materialized view cannot have RLS (`ERROR: … not supported for materialized views`). Supabase grants table privileges on `public` to the public roles by default. `guard:rls` should fail `create view` without `security_invoker = true`, and `create materialized view` without a same-file revoke from `anon` and `authenticated`.
5. **DB-R2-05: Dump freshness fails open.** It is "on once the project records a dump" (AC-13; opt-in table, REQ-001:67), so a dump job that never succeeds is never reported. Key it to the D3(b) exception row or `productionData`. With no recorded time, open an issue. Record the time only after the upload is confirmed: the object exists and its size is above 0.
6. **DB-R2-06: The sections have no version.** "Old shape against new shape fails" covers v1 against v2 only. When a later playbook version adds a section, one database reports it and the other doesn't, and the ADR doesn't say what happens. Add `version` to the output, and fail on a version mismatch with the same "apply `db/schema-fingerprint.sql`" instruction.

### C. Nice to have

7. **DB-R2-07:** The restore drill should decrypt with the offline key, so the drill proves the key is still held. Check that the header's expand migration `NNN` exists in the named tag (`git ls-tree v<release>`), not only that it is lower.
