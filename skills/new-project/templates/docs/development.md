# Development workflows

Every change follows the same path: a branch, `npm run check` green on your machine, a draft pull request marked ready when done, a merge (which deploys staging), any step outside GitHub with the owner's go-ahead, then the owner's Release. The rules are in [`AGENTS.md`](../AGENTS.md).

## Change the page
1. Edit `src/`. Never edit `index.html`: it's built.
2. Logic that doesn't touch the page goes in `src/core.js`, with a test.
3. `node scripts/build.mjs`, then `npm run check`.

## Add a database change
1. The next numbered file in `db/migrations/`, safe to run more than once.
2. New `security definer` functions are revoked from `anon` and `authenticated`, or allowlisted on purpose in `tests/playbook.config.mjs`.
3. After the merge, apply it to staging and prove it ([runbook](runbooks/migrations.md)).

## Keep the docs current
| When you change… | Update |
|---|---|
| A part of the stack | [`architecture/overview.md`](architecture/overview.md) |
| A workflow | [`architecture/ci-cd.md`](architecture/ci-cd.md) |
| Something security-relevant | `docs/security/risk-register.md` |
