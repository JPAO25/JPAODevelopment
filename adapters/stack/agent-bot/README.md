# Stack adapter: agent or bot

A scheduled agent or bot on Node 20+ with no npm dependencies: each run fetches allowlisted sources through a guard, keeps only clean items, and writes its data. CI is GitHub Actions; runs are started by hand or by a dependable outside clock.

It suits scrapers, data collectors, monitors, and agents that act on a schedule. Its baseline is the playbook's untrusted-data-pipeline runbook: allowlisted fetching, budgets, a kill switch, sandbox-only accounts, and an empty run that fails.

| Path | What it is |
|---|---|
| [`tech-stack.md`](tech-stack.md) | The parts, why each was chosen, and the one check command |
| `new-project.sh`, `scaffold.mjs` | The scaffold, shared with the other Node adapter (the self-test keeps them identical) |
| `files.json`, `adapter.json`, `VERSION` | What gets copied, and as sync or seed; the defaults a project records; the playbook version |
| `templates/` | The bot (`src/bot.mjs`, `src/guard.mjs`), its tests, the guards, the Check and Run workflows, docs and runbooks |
| [`skills/new-project.md`](skills/new-project.md) | Day 0 and Day 1 on this stack |
| [`skills/release.md`](skills/release.md) | Releasing and rolling back a bot |

Skills that don't apply on this stack: **apply-migration** (no database, and the owner or the clock starts production runs, so the agent never needs access). A bot that adds one takes the database steps from another stack adapter.
