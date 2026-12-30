---
name: apply-migration
description: "Write, apply and prove a database migration on staging or production: order, a fingerprint of each changed function against the repo, grants, a rolled-back behaviour test, and a record in the PR. Use after a migration PR merges, or when the owner says he's releasing."
---

# Apply a migration

When a database migration has to reach staging or production, or when one is being written. If the repository has its own `docs/runbooks/migrations.md`, that's the project's copy of these steps: follow it where it differs. The exact queries and scripts for the project's database are in its stack adapter: `adapters/stack/<stack>/skills/apply-migration.md` (the stack is named in the project's `.playbook.json`). A stack with no such file: hash each changed definition in the repository and in the database with the same query, compare them by hand, and record both.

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

- Use the next number, and make it **safe to run more than once**.
- A new privileged function says in the **same** file who may call it, and nobody else can. Granting it to the public is a decision, added to the test allowlist.
- **Replacing a function:** copy the newest body verbatim, keep the exact signature, restate who may call it at the end, and add a test that the new body equals the old one apart from the planned changes.
- Public functions call the per-caller guard first.
- No data changes hidden in a schema migration. No secrets in a migration.
- Add a behaviour test that applies every migration twice to a local copy of the database and runs the behaviour files.

## How (through the database connector or console, with the service identity)

1. **Read the migration file whole**, from `main`.
2. **Before applying,** fingerprint every function it restates, both from the repo (at the commit before the migration) and from the database. If they differ, find out why before going on.
3. **Run the adapter's checks before applying**: the fingerprint file first, a fresh backup, and whether this migration removes something the live code still uses (`core/engineering/data-evolution.md` says when it may run).
4. **Apply** with the file's own text, **in number order, every missing one**, even when a later one restates the same function: a skipped file leaves a gap in the ledger and can lose a table or a grant. One transaction per file where the database allows it, with a limit on how long it waits for a lock. **If one fails, stop**: don't start the next, record how far it got, and tell the owner.
5. **Check after:**
   - **Text:** the repo's fingerprint on `main` equals the database's for every function touched.
   - **Grants:** who may call each function matches what the migration says.
   - **Behaviour:** call it as a public caller inside a transaction that is rolled back. Check that what should be accepted is and what should be refused is, so nothing is left behind.
   - **Canary** for a hot-path function (like the one that counts events): count events before. Fifteen minutes after applying to production, check that they still arrive. A quiet quarter-hour proves little; the rolled-back call is the real test.
6. **Check the live site**: the main addresses and the main data file answer with the product, not an error or an access sign-in page; production first.
7. **Record it** in the PR: which database, which migrations, the fingerprints, the grant check, the behaviour test.

## Undoing

For functions and grants, a **new** migration that restores the old bodies, applied to staging first. For one that dropped or narrowed data, a new migration only brings back an empty column: the data comes from a restore (`core/runbooks/backup-and-restore.md`), which is the owner's decision. Never hand-edit a live function.

## Afterwards

Release compares the staging and production **schema fingerprints** (a private function returning a hash of every function body and grant). That shows the two match **each other**. Step 5 is what shows they match **the repo**.
