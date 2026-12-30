# Cloudflare + Supabase: the apply-migration steps

How the **apply-migration** skill is carried out on Supabase (Postgres 16): the SQL, the scripts and the traps. The skill's `SKILL.md` holds the stack-free procedure. Apply through the Supabase connector, or the SQL editor, as the service role. The repo's `scripts/fn-fingerprint.mjs` gives the md5s the database must match.

## Writing a migration

- Make it safe to run more than once: `if not exists`, `create or replace`, `do $$ … $$` guards.
- A new `SECURITY DEFINER` function: `revoke execute … from public; revoke … from anon, authenticated;` in the **same** file, or grant it on purpose and add it to the test allowlist. Supabase grants EXECUTE on new functions in `public` to `anon` and `authenticated` automatically.
- **Replacing a function:** keep the **exact signature**. A new argument, even one with a default, creates a second overload with the default public grant. Restate the grants at the end.
- **From `optIns.migrationGuardsFrom` on** (the data-evolution standard): a migration that drops, renames, narrows a type, adds `NOT NULL` or a constraint, revokes from a public role, changes a function's arguments, uses `CASCADE` or runs DDL through `EXECUTE` starts with `-- contract: NNN after vX.Y.Z` (its expand migration and the release that shipped it). Every table gets `enable row level security` in the file that creates it; views use `with (security_invoker = true)`. The file ends with its ledger line, which `tests/migrations.test.mjs` prints when it's missing:
  ```sql
  do $$ begin if to_regclass('public.migration_ledger') is null then raise exception 'apply db/schema-fingerprint.sql first'; end if; end $$;
  insert into public.migration_ledger (n, file, contract) values (7, '007_items_note.sql', null)
    on conflict (n) do update set file = excluded.file, contract = excluded.contract;
  ```
- Behaviour tests: a local runner (for example `db/test/run.sh`) applies every migration twice against a local Postgres 16 and runs the behaviour files.

## Before applying to production

1. **The fingerprint file first.** `db/schema-fingerprint.sql` is safe to run again; apply it before the migrations whenever it changed or the database's `playbook_schema()->>'version'` is older than the file's. Then the migrations, in order.
2. **The contract check:** `node scripts/release-check.mjs --pre-apply db/migrations/NNN_name.sql --db-version <version>` stops a contract migration whose named release production hasn't moved past yet, and a fingerprint file the database hasn't caught up with. Under the nightly-dump exception, run the Dump workflow first and add `--dump-at <settings.last_dump_at> --session-start <when you started>`: a contract whose dump is older than the session stops (`docs/runbooks/backup-and-restore.md`).

## Fingerprint before applying

For every function the migration restates:

```sh
git worktree add /tmp/before <commit-before-the-migration> && (cd /tmp/before && node scripts/fn-fingerprint.mjs fn_a fn_b); git worktree remove /tmp/before
```
```sql
select proname, md5(prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and proname in ('fn_a','fn_b') order by 1;
```

If the md5s differ, find out why before going on. An older body may have been applied with its comments stripped, so compare the logic.

## Check after

- **Text:** `node scripts/fn-fingerprint.mjs …` on `main` equals the database's `md5(prosrc)` for every function touched.
- **Grants:** `has_function_privilege('anon', 'public.fn(args)', 'execute')`, and the same for `authenticated`, match what the migration says.
- **Behaviour:** `begin; set local role anon; select public.fn(…); … rollback;`
- **Live site:** `<domain>/`, `www.<domain>/` and the main data file answer 200 with the product, not an error or a Cloudflare Access sign-in page; production first.

## The schema fingerprint

`db/schema-fingerprint.sql` defines `playbook_schema()` and the `migration_ledger` table, both closed to `anon` and `authenticated`. `health(p_token)` returns the fingerprint only to a caller with that database's health token (the `health_token_sha256` setting holds its digest). Release compares the two databases section by section (functions, tables, row-level security, grants, extensions, ledger) and checks production's ledger against the commit it ships (`scripts/release-check.mjs` explains it). It proves staging and production match each other; the md5 check above proves they match the repo.
