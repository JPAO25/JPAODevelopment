# Documentation standard

Docs live in the repo, change in the same PR as the code, and are tested.

## The set every project has

| File | Purpose | Kind |
|---|---|---|
| `README.md` | What the product does, its views, data, how to build, deploy and release | Current |
| `AGENTS.md` (and any file the AI platform's adapter adds to point at it) | The rules every change follows, short, linking to the detail | Current |
| `CHANGELOG.md` | One section per version | Current |
| `docs/README.md` | **The index**: every page in `docs/`, with one line on each (tested) | Current |
| `docs/development.md` | How to make each kind of change, plus the "Keep the docs current" table | Current |
| `docs/design-system.md` | Tokens, identities, components, words, accessibility | Current |
| `docs/architecture/overview.md` | The stack diagram and the parts | Current |
| `docs/architecture/ci-cd.md` | Every workflow (tested), the bot, how a change reaches the site, declined options | Current |
| `docs/architecture/database.md` | Who can reach what, tables, scheduled jobs (tested) | Current |
| `docs/architecture/<part>.md` | Edge functions (tested), request flow, data pipeline | Current |
| `docs/runbooks/*.md` | Step-by-step procedures | Current |
| `db/README.md` | Every table, public function, job, setting and useful query | Current |
| `docs/adr/NNNN-*.md` | Decisions | **Historical** |
| `docs/adr/delivery-record.md` | What each decision became: PRs, tests, the check by hand, known limits, follow-ups | Current |
| `docs/adr/verify-by-hand.md` | One checklist per decision that depends on an outside system | Current |
| `docs/research/YYYY-MM-*.md` | Investigations | **Historical** |
| `docs/plans/YYYY-MM-DD-*.md` | Implementation plans (the **plan-implementation** skill) | Current until the last pull request merges, then **Historical** |
| `docs/security/risk-register.md` | The living list of risks | Current |
| `docs/architecture/built-snapshot.md` | What's built, each part with its ADR and state; written by the **consistency-sweep** skill | Current |
| `docs/decisions.md` | The decision log: every owner decision, the same turn (`process/work-tracking.md`) | Current, append-only |
| `docs/model-register.md` | Projects that state figures: every number in force (`process/evidence-and-claims.md`) | Current |
| `docs/tests/TR-NNN-*.md` | Projects that state figures: test plans (committed before the run) and reports | **Historical** |
| `docs/handover.md` | Optional: what doesn't change day to day | Current |
| `docs/security/YYYY-MM-DD-*.md` | Reviews and incident write-ups | **Historical** |

**Current** docs must match the system now: fix them in every PR that changes the system. **Historical** docs record what was planned or found at the time. Fix only broken links or typos, or add a dated note ("*Changed 2027-03-14:* …") where readers would otherwise be misled.

## Keep the docs current

| When you change… | Update |
|---|---|
| A part of the stack, an outside service | `architecture/overview.md` |
| A data pipeline, gate or id scheme | its architecture page and its procedure |
| A workflow, the bot, the deploy | `architecture/ci-cd.md` |
| A table, a function's access, a scheduled job | `architecture/database.md`, `db/README.md` |
| An edge function | `architecture/edge-functions.md` |
| Something security-relevant | `docs/security/risk-register.md` |
| Something people notice | `CHANGELOG.md`, under Unreleased |
| An ADR's build step merges | the ADR's implementation note, `docs/adr/delivery-record.md` (the **close-out** skill) |
| A page, function, table, job or workflow added or removed, once the project has a snapshot | its row in `architecture/built-snapshot.md`, not the page's commit |
| An owner decision | `docs/decisions.md`, the tracker issue, the ADR's Amendments table if it changes the ADR (`process/work-tracking.md`) |
| A number in force | `docs/model-register.md`, the changelog line (`process/evidence-and-claims.md`) |
| A new doc | `docs/README.md` |

## Diagrams

- **Mermaid** in fenced blocks (most code hosts draw them). Preview at mermaid.live before pushing.
- **Colours are a fixed legend:**

  | Meaning | Fill / stroke / text |
  |---|---|
  | Our code and setup (a CI step) | `#EEEDFE` / `#534AB7` / `#26215C` (purple) |
  | Third-party service, or scheduled with no person | `#E1F5EE` / `#0F6E56` / `#04342C` (teal) |
  | Destination (hosting, the live site) | `#F1EFE8` / `#5F5E5A` / `#2C2C2A` (grey) |
  | The owner starts it | `#FAEEDA` / `#854F0B` / `#412402` (amber) |
  | Failure path | coral |
  | A platform or job a group runs in | `fill:none`, dashed `stroke-dasharray:6 4` |

- Add a **Legend** subgraph when a new kind of node appears.
- Redraw when the **arrows** stop matching reality, not only the labels. Tests check syntax and that every part is named. Whether the arrows are right is your job.

## Writing a runbook

Use `docs/templates/runbook-template.md`. A runbook has: **when to use it**, **why it exists** (the incident or lesson behind it), a **When** table (step | where | go-ahead), numbered **How** steps with exact commands, **Checks after** ending with **Worked if** (what the person running it sees when it worked), **Security, every time**, and **If something fails** (message | what to do). Write UI steps field by field, matching the form exactly. For example, a hosting dashboard may split an address into Subdomain plus Domain, where an empty Subdomain means the live site.

## Tested (see `tests/docs.test.mjs`)

- Every Mermaid block starts with a known type and closes its subgraphs and blocks. A class applied to an unknown node fails.
- Relative links resolve.
- Backticked repo paths in current docs exist.
- `docs/README.md` lists every page.
- The CI page names every workflow, the functions page every function, and the database page every scheduled job.
