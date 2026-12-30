# Stack adapter: Python service

An HTTP JSON service on the Python 3.11+ standard library, with no dependencies, and its guards written in Python's `unittest`. CI is GitHub Actions. The playbook's files are scaffolded and upgraded by the shared Node engine (Node 20+, only when scaffolding or upgrading); the project itself needs only Python.

It suits APIs, internal services and back ends that a separate front end calls.

| Path | What it is |
|---|---|
| [`tech-stack.md`](tech-stack.md) | The parts, why each was chosen, and the one check command |
| `new-project.sh`, `scaffold.mjs` | The scaffold (the shared engine; the self-test keeps it identical across adapters) |
| `files.json`, `adapter.json`, `VERSION` | What gets copied, and as sync or seed; the defaults a project records; the playbook version |
| `templates/` | The service (`src/service/`), its tests, the guards in Python, the Check workflow, docs and runbooks |
| [`skills/new-project.md`](skills/new-project.md) | Day 0 and Day 1 on this stack |
| [`skills/release.md`](skills/release.md) | Releasing and rolling back a service |

Skills that don't apply as written: **apply-migration** (no database yet, and the owner deploys to production, so the agent never needs access). A service that adds one writes its migration steps here, as `skills/apply-migration.md`, in the same shape as the Cloudflare + Supabase adapter's.
