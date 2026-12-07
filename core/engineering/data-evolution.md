# Data evolution

A database outlives every release that writes to it. During a release, and after a rollback, the code running is not the code that last changed the schema, so every change to the schema has to work with the code on both sides of it. On a past project, a column renamed in the same release as the code that read it broke the site for the minutes between the migration and the deploy, and a rollback afterwards broke it again.

## Rules

1. **Expand, then contract.** A change that only adds (a table, a nullable column, a column with a default, an index, a new function next to the old one) is an *expand*: the previous release keeps working. A change that removes or narrows (a drop, a rename, a type change, a new `NOT NULL` or constraint, a revoke from a public role, a function's arguments changing, a `CASCADE`, schema changes run as dynamic SQL) is a *contract*, and it ships in a later release than the expand it depends on.
2. **A contract migration says so in its first lines**, before any statement: `-- contract: NNN after vX.Y.Z`, naming the expand migration it follows and the release that shipped it. It merges only once that release is on production, and it is applied to production only once a *later* release is: by then no running code needs what it removes.
3. **Undoing a contract takes a restore, not a rollback.** A rollback replaces code, not data. Rolling back past a contract migration would run code that needs what the contract removed, so Release refuses to ship a commit older than a contract production already has; recovering from a bad contract is a restore (the backup and restore runbook).
4. **Every migration records itself in the database's ledger** as its last statement: its number, its file and, for a contract, its header. The ledger is how Release knows which migrations production has, without trusting anyone's memory of what was applied.
5. **Staging and production are compared as a whole**, not just their functions: functions with their grants, tables and columns, row-level security, grants on tables, extensions and the ledger, each section fingerprinted separately so a difference names the part that differs. The fingerprint is private: only a caller with that environment's token sees it.
6. **Tables keep row-level security on with no policies** (baseline rule 3). A table gets it in the migration that creates it; turning it off, or adding a policy that isn't on the project's allowlist, fails. A view reads its tables as the caller; a materialized view, which can't have row-level security, is revoked from the public roles.
7. **Release tags are trusted only when production holds them.** A tag anyone can push can't make a contract look released: only a tag whose commit is on the production branch counts.
8. **The rules apply from a cutoff.** Migrations written before the project opted in are history and aren't re-read; the cutoff, once set, never moves forward (`process/playbook-versions.md`).

## Enforced by

`guard:migration-contract`: rules 1, 2 and 4, on every migration from the cutoff on, including that a contract's expand migration shipped in the release it names. `guard:rls`: rule 6. `guard:fingerprint` and `guard:ledger`: rules 3, 5 and 7, on fixtures in the check and on the live databases in Release. A contract applied to production too early is stopped by the pre-apply step of the **apply-migration** skill, which is review: nothing runs it for you. `guard:fingerprint-sql`: the fingerprint and ledger on a real database. Rule 8: `guard:opt-in`.
