---
name: apply-migration
description: Write, apply and prove a database migration on staging or production (Supabase/Postgres): order, md5 fingerprint against the repo, grants, rolled-back anon test, record in the PR. Use after a migration PR merges, or when the owner says he's releasing.
---

# Apply a migration

When a database migration has to reach staging or production, or when one is being written. If the repository has its own `docs/runbooks/migrations.md`, that's the project's copy of these steps: follow it where it differs. The repo's `scripts/fn-fingerprint.mjs` gives the md5s the database must match.

**The go-ahead decides the target.** A merged PR is the go-ahead for **staging** only. **Production** needs the owner saying he's releasing ("I'm releasing", "apply it") in this session. Never apply to production at any other time, and never before the PR has merged. Ask in a paragraph of its own: "Apply migration NNN to production?"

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
   git checkout <commit-before-the-migration> && node scripts/fn-fingerprint.mjs fn_a fn_b
   ```
   ```sql
   select proname, md5(prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and proname in ('fn_a','fn_b') order by 1;
   ```
   If the md5s differ, find out why before going on. An older body may have been applied with its comments stripped, so compare the logic.
3. **Apply** with the file's own text, **in number order, every missing one**. If a later migration restates the same function, you may apply only the newest body, and say so.
4. **Check after:**
   - **Text:** `node scripts/fn-fingerprint.mjs …` on `main` equals the database's `md5(prosrc)` for every function touched.
   - **Grants:** `has_function_privilege('anon', 'public.fn(args)', 'execute')` and the same for `authenticated` match what the migration says.
   - **Behaviour:** `begin; set local role anon; select public.fn(…); … rollback;` Check that what should be accepted is and what should be refused is, so nothing is left behind.
   - **Canary** for a hot-path function (like the one that counts events): count events before. Fifteen minutes after applying to production, check that they still arrive. A quiet quarter-hour proves little; the rolled-back call is the real test.
5. **Check the live site**: `<domain>/`, `www.<domain>/` and the main data file answer 200 with the product, not an error or an Access sign-in page; production first.
6. **Record it** in the PR: which database, which migrations, the md5s, the grant check, the behaviour test.

## Undoing

Undoing takes a **new** migration that restores the old bodies, applied to staging first. Never hand-edit a live function.

## Afterwards

Release compares the staging and production **schema fingerprints** (a private function returning a hash of every function body and grant). That shows the two match **each other**. Step 4 is what shows they match **the repo**.
