# Stack adapter: Cloudflare + Supabase

A static site on Cloudflare Workers (static assets), Supabase behind it (Postgres, edge functions, Vault), and Node (20 at least; the workflows pin 22) with no npm dependencies. It's the stack every playbook project used up to v1.4, and still the default.

It suits sites and small products whose pages can be built ahead of time, with a database for counts, settings and small records. For a different stack, copy this folder as a starting point and change the files named in [`tech-stack.md`](tech-stack.md).

## What's here

| Path | What it is |
|---|---|
| [`tech-stack.md`](tech-stack.md) | The layers, why each was chosen, the repo layout, the `package.json` contract, and what was declined |
| `new-project.sh`, `scaffold.mjs` | The scaffold: copies the templates, fills in the values, writes `.playbook.json` |
| `files.json` | Every template, whether it's **sync** (the playbook owns and upgrades it) or **seed** (copied once, then the project's), and which profiles get it when not all do |
| `VERSION` | The playbook version these templates belong to; always equal to the family's |
| `templates/` | What a new project gets: guard tests, scripts, workflows, docs, the starter site, the first migration |
| [`skills/new-project.md`](skills/new-project.md) | Day 0 to Day 2: the scaffold command and every dashboard field |
| [`skills/apply-migration.md`](skills/apply-migration.md) | The SQL and scripts that fingerprint, apply and prove a migration |
| [`skills/release.md`](skills/release.md) | Starting the Release workflow, the staging gate, and rolling back on this stack |
| [`runbooks/staging-environment.md`](runbooks/staging-environment.md) | Setting up staging without endangering production |
| [`runbooks/secrets-rotation.md`](runbooks/secrets-rotation.md) | Where secrets live on this stack, and how to rotate them |
| [`diagrams/code-to-production.html`](diagrams/code-to-production.html) | The path to production on this stack (and `.mmd` for repos) |

## How a project uses it

The scaffold records `"adapters": { "stack": "cloudflare-supabase", "ci": "github-actions", "ai": "claude" }` in the project's `.playbook.json`. Upgrades point `playbook-drift.mjs --playbook` at this folder.
