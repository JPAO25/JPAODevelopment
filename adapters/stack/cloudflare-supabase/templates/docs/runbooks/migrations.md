# Runbook: applying a database migration

**When:** after a PR that adds `db/migrations/NNN_*.sql` merges (staging), and when the owner says he's releasing (production).
**Who:** the agent session that worked on it. **Nothing applies migrations automatically**: not the merge, the deploy, or the Release.

## Why this exists

On a past project, three migrations merged and a Release ran, but none had been applied to either database. The PRs said they'd apply "on merge", as if that happened by itself. The Release's database check passed anyway, because it compares staging with production, and **both were missing the same migrations**. For about a day, the new features' events were quietly refused and their off switches did nothing. Nothing errored: a broken counting function just looks like a quiet day.

## When

| Step | Database | Go-ahead |
|---|---|---|
| 1. The PR merges | **Staging**, right away, in the same session | The merge |
| 2. The owner says he's releasing | **Production**, before the Release runs | "I'm releasing" / "apply it" |

Never apply to production at any other time without the go-ahead, and never before the PR has merged. If the session ends before step 1 is done, say so in the PR.

## Writing a migration (before the PR)

- Use the next number, and make it **safe to run more than once** (`if not exists`, `create or replace`, `do $$ … $$` guards).
- A new `SECURITY DEFINER` function: `revoke execute … from public; revoke … from anon, authenticated;` in the **same** file, or grant it on purpose and add it to the test allowlist.
- **Replacing a function:** copy the newest body verbatim, keep the **exact signature** (a new argument, even one with a default, creates a second overload with the default public grant), restate the grants at the end, and add a test that the new body equals the old one apart from the planned changes.
- Public functions call the per-caller guard first.
- No data changes hidden in a schema migration. No secrets in SQL.
- Add a behaviour test: a local runner (for example db/test/run.sh) applies every migration twice against a local Postgres 16 and runs the behaviour files.

## How (through the database connector, as the service role)

1. **Read the migration file whole**, from `main`.
2. **Before applying,** for every function it restates:
   ```sh
   git worktree add /tmp/before <commit-before-the-migration> && (cd /tmp/before && node scripts/fn-fingerprint.mjs fn_a fn_b); git worktree remove /tmp/before
   ```
   ```sql
   select proname, md5(prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and proname in ('fn_a','fn_b') order by 1;
   ```
   If the md5s differ, find out why before going on. An older body may have been applied with its comments stripped, so compare the logic.
3. **For production,** apply `db/schema-fingerprint.sql` first if it changed, and run `node scripts/release-check.mjs --pre-apply db/migrations/NNN_name.sql --db-version <version>`. It stops a migration that removes something too early.
4. **Apply** with the file's own text, **in number order, every missing one**. Never skip one because a later file restates the same function: it leaves a gap in the ledger, and can lose a table or a grant.
5. **Check after:**
   - **Text:** `node scripts/fn-fingerprint.mjs …` on `main` equals the database's `md5(prosrc)` for every function touched.
   - **Grants:** `has_function_privilege('anon', 'public.fn(args)', 'execute')` and the same for `authenticated` match what the migration says.
   - **Behaviour:** `begin; set local role anon; select public.fn(…); … rollback;` Check that what should be accepted is and what should be refused is, so nothing is left behind.
   - **Canary** for a hot-path function (like the one that counts events): count events before. Fifteen minutes after applying to production, check that they still arrive. A quiet quarter-hour proves little; the rolled-back call is the real test.
6. **Check the live site** ([live-site check](live-site-check.md)).
7. **Record it** in the PR: which database, which migrations, the md5s, the grant check, the behaviour test.

## Undoing

Undoing takes a **new** migration that restores the old bodies, applied to staging first. Never hand-edit a live function. If the migration dropped or narrowed something, the data is gone from the live database: that takes a restore ([backup and restore](backup-and-restore.md)), and the owner's decision.

## Afterwards

Release compares the staging and production **schema fingerprints** (a private function returning a hash of every function body and grant). That shows the two match **each other**. Step 5 is what shows they match **the repo**.
