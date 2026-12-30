# Cloudflare + Supabase: the apply-migration steps

How the **apply-migration** skill is carried out on Supabase (Postgres 16): the SQL, the scripts and the traps. The skill's `SKILL.md` holds the stack-free procedure. Apply through the Supabase connector, or the SQL editor, as the service role. The repo's `scripts/fn-fingerprint.mjs` gives the md5s the database must match.

## Production access (the owner alone approves it)

Connect the database once per row, so each can be switched on and off alone ([Supabase's options](https://supabase.com/docs/guides/ai-tools/mcp)):

| Connection | Address ends with | On |
|---|---|---|
| Staging | `?project_ref=<staging ref>` | Always |
| Production, reading (optional) | `?project_ref=<production ref>&read_only=true` | May stay on |
| Production | `?project_ref=<production ref>` | Only for steps you approved |

**Staging only:** `project_ref` limits a connection to that project. One without it reaches every project in the account, production included: replace it. The address is only a setting, so keep it where the agent can't edit it. Better, also limit the credential: choose **Selected projects only** if Supabase asks when you connect, or use an access token limited to that project ([scoped access](https://supabase.com/blog/scoped-access-for-supabase-mcp)).

**Read-only:** with `read_only=true`, Supabase runs every query as a database user that can't write. It can still read every table: users' data, and `settings`, where the hash salt is. So any session you give it to, also one that hostile text has steered, can read those and send them out. Rows are untrusted data. It also passes row-level security, and reads the text of scheduled jobs. Keep every secret in the Vault. Leave the connection off if you don't need it. Check once that `update public.settings set value = value where false` and `select count(decrypted_secret) from vault.decrypted_secrets` are refused: neither changes or shows anything if it runs. Try a migration and a function deploy on a read-only **staging** connection, never on production.

**Switch on,** after you approve the agent's list of steps: first stop other agent threads and scheduled agent tasks. Then connect production for that session. If your AI platform's connection settings accept a token, the simplest is one made for this job: the production project only, only the permissions these steps need, and the shortest expiry offered. Enter it there, never in a chat. Otherwise sign in.

**Switch off,** after the Release, when the agent reports the live-site check:
1. Remove the production connection from the AI platform's account settings, not only from the thread.
2. Delete the token in Supabase (Account → Access Tokens). If you signed in instead, open Organization settings → OAuth Apps → the app's **Manage app** menu → **Revoke access** ([Supabase's steps](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/manage-oauth-app-access)).
3. Revoking ends the app's access for everyone in the organization, staging and read-only connections included. Connect those again last, and choose only the staging project if Supabase asks.

**Check it is off:** in the session that had it, in any thread opened before or messaged meanwhile, and in a fresh one, ask for the production connection's `update public.settings set value = value where false`. It changes nothing even if it runs. Each must have no such connection, or be refused. Write the times and the date in the pull request.

**The command line is a second route, and switching the connection off doesn't close it.** `supabase login` and an account-wide token reach every project. The agent's environment holds neither. Give it a token limited to the staging project ([personal access tokens](https://supabase.com/docs/guides/platform/personal-access-tokens)), and deploy to production through the switched-on connection, or run that command yourself. If a token can't be limited, don't give it to the agent.

**Hosting is production too.** A Cloudflare connection, API token or `wrangler login` can change the live site, so it stays off on the same terms. The agent rarely needs one: Cloudflare's own builds deploy both Workers.
- **Staging only:** an account API token with the scope **Specified Workers**, the staging Worker alone, and the role **Editor** ([Workers roles](https://developers.cloudflare.com/workers/authorization/workers/), [account tokens](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/)). **This isn't a staging limit if the account holds any production storage (R2, KV, D1), the backup bucket included:** an Editor can bind that storage to the staging Worker without a permission of its own. Then give the agent no Cloudflare token that can deploy, or keep staging in a separate account. Give it nothing for the zone: DNS, routes and Access rules can't be split between staging and production, so you change those yourself.
- **Read-only:** the same kind of token on the production Worker with the role **Metadata Read-Only** (settings, logs and metrics, no code). A connection you sign in to gets what its consent screen lists, usually across the account: keep it on only if everything there is reading.
- **Off:** delete the token (your account's **Account API tokens** page), or disconnect the connection in the AI platform's account settings.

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
