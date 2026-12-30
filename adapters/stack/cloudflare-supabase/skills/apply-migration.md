# Cloudflare + Supabase: the apply-migration steps

How the **apply-migration** skill is carried out on Supabase (Postgres 16): the SQL, the scripts and the traps. The skill's `SKILL.md` holds the stack-free procedure. Apply through the Supabase connector, or the SQL editor, as the service role. The repo's `scripts/fn-fingerprint.mjs` gives the md5s the database must match.

## Production access (the owner alone approves it)

Connect the database twice, once per project, so each can be switched on and off alone ([Supabase's options](https://supabase.com/docs/guides/ai-tools/mcp)):

| Connection | Address ends with | On |
|---|---|---|
| Staging | `?project_ref=<staging ref>` | Always |
| Production | `?project_ref=<production ref>` | Only for steps you approved |

Switch the production one on for the session when you approve the agent's list of steps, and off after the Release, when the agent reports the live-site check. `project_ref` limits a connection to that project. A connection with no `project_ref` reaches every project in the account, production included: replace it. The address is only a setting, so keep it where the agent can't edit it.

**The command line is a second route, and switching the connection off doesn't close it.** `supabase login` and an account-wide token reach every project. The agent's environment holds neither. Give it a token limited to the staging project ([personal access tokens](https://supabase.com/docs/guides/platform/personal-access-tokens)), and deploy to production through the switched-on connection, or run that command yourself. If a token can't be limited, don't give it to the agent.

**Hosting is production too.** A Cloudflare connection, API token or `wrangler login` can change the live site, so it stays off, or limited to reading, on the same terms.

**Which project am I on?** The connection's project URL must match that environment's address in `config/environments.json`. Check it before the first change.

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

## Server functions (Supabase Edge Functions)

1. **Read what's deployed** through the connector (get the function's files) or `supabase functions download <name> --remote=<ref>` in a scratch folder, and compare it with `supabase/functions/<name>/` at the last deployed commit.
2. **Deploy from `main`**, staging first: the connector's deploy with every file the function imports, or, for staging, `supabase functions deploy <name> --remote=<staging ref>`. An older command-line version calls that option `--project-ref`; `supabase functions deploy --help` shows yours.
3. **`verify_jwt: false`** for a function that checks its own callers, as this stack's do. The connector's default is `true`, and a deploy that forgets it turns away every caller without a Supabase JWT before your own check runs. Set it in `supabase/config.toml` too (`[functions.<name>]`, `verify_jwt = false`), so the command line keeps it.
4. **Prove it:** read the files back and compare; call it with no credentials (refused), then as an allowed caller. The new version serves at once, so production's check comes straight after its deploy.
5. **Undo:** deploy the folder from the last good commit (`git worktree add /tmp/before <commit>`).

A changed file under a shared folder (`_shared/`) means redeploying every function that imports it. Secrets are set separately (the stack adapter's secrets-rotation runbook).

## The schema fingerprint

`db/schema-fingerprint.sql` defines `playbook_schema()` and the `migration_ledger` table, both closed to `anon` and `authenticated`. `health(p_token)` returns the fingerprint only to a caller with that database's health token (the `health_token_sha256` setting holds its digest). Release compares the two databases section by section (functions, tables, row-level security, grants, extensions, ledger) and checks production's ledger against the commit it ships (`scripts/release-check.mjs` explains it). It proves staging and production match each other; the md5 check above proves they match the repo.
