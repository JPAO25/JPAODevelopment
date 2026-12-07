# Database review: ADR-0001 and REQ-001 to REQ-004 (branch `adr-0001-sdlc-practices`, commit `d5f0e0b`)

## Verdict: go, with conditions

Rule 3 aims at the right gap. Today nothing stops a destructive migration from breaking the commit that rollback would release. The fingerprint also checks functions only. As written, though, five gaps block it. (1) The schema fingerprint isn't shipped, so extending it is a hand step, which conflicts with D2. (2) The new guards would scan every historical migration on upgrade. (3) The contract guard's trigger list misses this stack's main breaking change: a function's signature or grant. It can't detect "narrowing" at all. (4) The ledger has no design that works with how migrations are applied, or with what Release checks out. (5) D3's nightly dump adds a secret and a copy of personal data, and the ADR says it adds neither. Each needs a default that passes on an upgraded project, plus a unit test with fixtures.

Evidence was gathered on a throwaway Postgres 16 cluster (`/usr/lib/postgresql/16`), and from the Supabase backups documentation (https://supabase.com/docs/guides/platform/backups, fetched 2026-12-06).

## A. Blocking issues

1. **DB-01: The fingerprint the ADR extends isn't shipped, so extending it is a hand step (§2 rule 3, AC-4, D2).** Each project writes its own fingerprint function. `adapters/stack/cloudflare-supabase/skills/new-project.md:73` says "Add a schema-fingerprint migration (`release-check.mjs` explains the function)". The only definition is a comment at `templates/scripts/release-check.mjs:7-9`. `templates/db/migrations/` holds only `001_foundation.sql`. `release-check.mjs` is `sync` in `files.json`, so it upgrades every project. If it requires the new sections, every v2.4 project's Release fails at `release-check.mjs:21`. If it doesn't, AC-4's "covers tables, RLS…" isn't true on any existing project.
   **Condition:** ship the function as a playbook-owned, idempotent `create or replace` file outside the numbered sequence. A fixed `NNN_` would collide with project numbers. Example: `db/schema-fingerprint.sql`, `sync`, applied by the **apply-migration** steps. It returns keyed sections: `functions`, `tables`, `rls`, `policies`, `grants`, `extensions`, `ledger`. `release-check.mjs` compares every section that both databases report, and fails on any difference. It warns by name on a missing section ("not covered: tables, apply db/schema-fingerprint.sql"). Tests: (a) a v2.4-shaped response (fingerprint only) passes with the warning; (b) two responses whose `tables` differ fail and name the table.

2. **DB-02: The new guards would fail existing projects on upgrade (D2, §9).** `tests/baseline.test.mjs` is `sync` (`files.json`), and it scans every migration (`baseline.test.mjs:17`, `:51`). Real projects already have historical DROPs. Postgres forces one for any return-type change: `create or replace function public.read_guard(...) returns int` gave `ERROR: cannot change return type of existing function. HINT: Use DROP FUNCTION read_guard(text,integer) first.` The RLS guard would also fail on any old table whose RLS was turned on in a later file.
   **Condition:** add a `migrationGuardsFrom` key to `tests/playbook.config.mjs` (a `seed` file, so it's never upgraded). When the key is absent, the contract and RLS guards are `skip`ped with a message naming the key. The scaffold seeds `2`. The "After upgrading" line says "optionally set it to your next migration number". Test: a fixture directory with a `drop table` below the cutoff passes, and the same file above the cutoff fails. The release PR's v2.4.0 upgrade runs green.

3. **DB-03: The contract trigger list misses the real breaking cases and cannot see "narrowing" (AC-3).** In this stack the functions *are* the API (`templates/docs/architecture/database.md:3`). The change that breaks the previous commit is a dropped or re-signatured function, or `revoke execute … from anon` on a function the old page calls. AC-3's DROP/RENAME/narrow-type list doesn't name revoke. Also missed: `alter column … set not null`, `add column … not null` without a default, `add constraint` (check or unique), `truncate`, `… cascade`, and DDL inside `execute '…'` in a `do` block. "Narrows a type" can't be read from text: Postgres accepted `int → bigint → int` without complaint. False positives: DDL words inside `$$` bodies, such as `delete from` at `001_foundation.sql:24`, and the idempotent idiom `drop trigger|index … if exists x` followed by `create … x` in the same file. Also, `strip()` (`baseline.test.mjs:18`) removes `--` lines, so it would delete the `-- contract:` header itself.
   **Condition:** read the header from raw text. Remove dollar-quoted bodies before matching DDL. Flag every `alter column … type`, any drop of a function or a column, revoke from `anon`/`authenticated`, `set not null`, `not null` without a default, `add constraint`, `truncate`, `cascade`, and `execute` of DDL. Exempt a drop that is followed by a create of the same object in the same file, except functions whose signature changes. Test: a fixture table of at least 12 good and bad migrations, including `001_foundation.sql` (must pass) and a `drop function f(int); create function f(int, text)` (must fail without the header).

4. **DB-04: The ledger has no working design (rule 3, AC-4).** Nothing records applied migrations today. The platform's own history table is written only by its CLI or migration tool, but the adapter allows the SQL editor (`skills/apply-migration.md:3`). Release checks out `main` (`templates/github/workflows/release.yml:134-137`), not the released `SHA`. "Ledger vs repo" would compare the wrong tree. Rolling back by releasing an older commit (ADR §1) leaves the ledger *ahead* of that tree, which is safe for expand migrations and dangerous for contract ones.
   **Condition:** add a playbook-owned `public.migration_ledger(n int primary key, file text, applied_at timestamptz)`, with RLS on and revoked. Each migration at or above `migrationGuardsFrom` ends with an idempotent upsert of its own row, and the guard checks for it. The fingerprint reports the ledger. `release-check` compares it with `git ls-tree $SHA db/migrations`. It fails if the ledger is behind. If the ledger is ahead, it fails only when an applied migration missing from `$SHA` has a `-- contract:` header. With no ledger section, it warns (D2). Tests: three unit cases (behind, ahead with expand only, ahead with contract).

5. **DB-05: D3's nightly dump adds a secret and copies personal data off-platform, and the ADR says it does neither (§4, §5, §9).** The ADR says "Release A adds no new secrets or hosts" (ADR:132) and "No change to what any project collects" (ADR:143). A dump needs the database password in CI and a place to keep the file. Workflow artifacts can be read by anyone with read access to the repository. Supabase's docs say daily backups cover only "Pro, Team, and Enterprise Plan projects". They recommend that free projects "regularly export their data using the Supabase CLI `db dump` command". Backups also "do not include objects you store via" Storage. Baseline rule 32 (`core/security/security-baseline.md:76`) forbids production data in staging or development, so a drill can't restore into staging.
   **Condition:** the adapter runbook specifies a dump of schema, data and roles. It is encrypted before it leaves the runner, to a key held offline. It goes to one named private store with a retention period (rule 30), and the database password is recorded as an identity. The exception row carries an expiry. The drill restores into a throwaway database and passes the DB-01 fingerprint and the DB-04 ledger check. Fix the §4 and §5 rows. Tests: a workflows test fails a dump job that uploads an unencrypted file; a docs test fails an exception row without an expiry.

## B. Should fix

6. **DB-06: The current fingerprint formula skips functions whose grants are the defaults, the riskiest kind.** `proname || md5(prosrc) || proacl::text` (`release-check.mjs:8`) is NULL when `proacl` is NULL, and `string_agg` drops NULLs. Locally, `f1` (default ACL) and `f2` (revoked) gave the input `f2…{postgres=X/postgres}` with `items=2`: `f1` was missing. Ordering only `by proname` is also nondeterministic for overloads. **Fix:** `coalesce(proacl::text,'default')`, `p.oid::regprocedure::text` as the key and the order. Test it on local Postgres.

7. **DB-07: Staging and production must be able to match.** Hash only objects in `public`. Report extension *names* but not versions: the platform upgrades those per project. Order columns by name, not `attnum`, since dropped columns leave gaps. Include `relrowsecurity`, `relforcerowsecurity`, `relacl` and the policy count.

8. **DB-08: The RLS guard should enforce baseline rule 3 whole.** Rule 3 says "row-level security on with **no policies**", enforced only by `review` (`security-baseline.md:15`). The guard should also cover `create table … as`, `… partition of`, and quoted or schema-qualified names. It should fail on `create policy`, which makes the `drop policy if exists` false positive moot in this stack. Then update rule 3's "Enforced by".

9. **DB-09: Undoing a contract migration isn't a new migration.** `skills/apply-migration/SKILL.md:49` says "Undoing takes a new migration that restores the old bodies". After a column is dropped, only a restore brings the data back. Say so, and state the backup check that comes before applying a contract migration.

10. **DB-10: The drill-date guard needs a default.** Gate the 92-day check on a config flag such as `productionData: true`, absent meaning skip, or a seeded runbook without a date fails every upgraded project (D2). State the honest RPO for a free plan: up to 24 hours.

## C. Nice to have

11. **DB-11:** Make `-- contract:` name the expand migration it completes (`-- contract: 014 after v1.3`). The guard checks that the number exists and is lower.
12. **DB-12:** `fn-fingerprint.mjs:21` matches only `create or replace` and `$$`, while `baseline.test.mjs:27` also accepts `create function`. The file filters differ too: `\d{3}_` at `fn-fingerprint.mjs:29` against `\d{3,}_` at `baseline.test.mjs:17`. Align them when extending.

## D. What's good and should stay

- "Nothing applies migrations automatically" and the go-ahead table (`templates/docs/runbooks/migrations.md:4`, `:12-15`).
- The split between staging-equals-production at Release and repo-equals-database at apply time (`migrations.md:55`). The ledger closes the remaining gap, and it shouldn't replace either check.
- The same-file revoke guard (`baseline.test.mjs:23-40`) and the exact-signature rule (`migrations.md:23`).
- `001_foundation.sql` is truly idempotent: it ran twice cleanly on Postgres 16.
- D3's direction: Supabase's docs confirm that free projects get no daily backups.

## E. Claims in the design that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| "the database fingerprint covers functions only" (§1) | No fingerprint ships at all; each project writes it. Functions with default grants are left out. | `new-project.md:73`; `release-check.mjs:7-9`; local test (DB-06) |
| Release A "adds no new secrets or hosts" (§4) | The D3(b) dump needs a database password and a store | ADR:132, :200; Supabase backups docs |
| Privacy: "No change" (§5) | Copies personal data to a new location | ADR:143 |
| A migration that "narrows a type" can be failed by a check (AC-3) | Postgres accepts both directions; text can't tell them apart | local `alter column a type bigint` / `type int` |
| The ledger is "compared with the repo at Release" (§2) | Release checks out `main`, not the released commit | `release.yml:134-137` |
