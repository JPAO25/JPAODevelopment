# Agent or bot: the stack

| Part | Choice | Why |
|---|---|---|
| Runtime | Node 20+, no npm dependencies | Nothing to install, nothing to keep patched beyond Node itself; the guard and the run are a few hundred lines |
| The guard | `src/guard.mjs`, pure functions | Every rule is tested without the network |
| Settings | `config/environments.json`, `config/sources.json` | Public, reviewed in pull requests, the same keys in every environment |
| Runs | The Run workflow, started by hand or by an outside clock through the API | CI schedulers can drift by hours or skip runs |
| Data | `data/items.json`, published by the project's data gate | Fetched content reaches `main` only after validation |
| Logs | JSON lines on stdout, one per event | Readable in the run log, parseable later, no secrets |

## The one check

`npm run check` is `node --test`: the bot's own tests and the playbook's guards (workflows, docs, engineering, SBOM, the playbook record). CI runs exactly that.

## Declined, and why

| Option | Why not |
|---|---|
| A headless browser for every source | Heavy, slow and a large attack surface; use one only for a source that needs it, as its own ADR |
| The CI scheduler as the clock | It drifts and skips under load |

## Interface docs

`docs/api/openapi.json` (OpenAPI 3.1) describes every interface: none served, and every outside API the bot calls. `guard:openapi` keeps it matched to the code. Read it locally with `node scripts/api-docs.mjs`, which serves Swagger UI from the `tools/api-docs/` lockfile on 127.0.0.1 only (install it once with `npm ci --prefix tools/api-docs --ignore-scripts`).
