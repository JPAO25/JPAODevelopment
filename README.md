# JPAODevelopment

How I take an idea to a tested, production-ready product, written down so other developers and AI agents can work the same way. It's a **development playbook**: a universal core of engineering standards, nineteen skills with machine-readable contracts, eleven workflows that chain them, and adapters for each stack, CI system and AI platform, all versioned together (**v3.0.0**). A scaffold gives every new project the same rules, checks and path to production from day one, so no project starts from zero.

**New here? Read [How it works](docs/how-it-works.md).** It covers what you need, the one-time setup, what to say for each kind of work, and how to make the playbook your own.

## In one minute

- **You decide; the agent does the work.** It branches, codes, tests, documents and opens pull requests. You merge, look at staging, and press Release.
- **Rules are tests.** Security, supply chain (a checked SBOM), engineering, design system, docs and CI rules are checked by the project's one check command on every change.
- **Staging before users.** Every merge deploys a private staging copy. Release refuses unless staging passed its browser test, the databases match, and the risk register has no open Critical or High.
- **Merged isn't proven.** A decision that depends on an outside system is Verified only when its check by hand passes, and each project's delivery record shows which decisions are proven.
- **Every change has a reason on file.** A one-page charter, requirements with checkable acceptance criteria, and status computed from evidence, never set by hand.
- **Fail loud inside, fail safe outside.** Errors aren't swallowed, stalls are detected, and a check that didn't run never counts as passed.
- **Risk decides autonomy.** Every action has a tier, T0 to T3; the agent acts alone only where the tier allows.
- **Any platform.** The core names no tool or AI platform; adapters carry the specifics, and each skill's contract says exactly what it needs.
- **Take on what the risk needs.** A project picks a profile (Lightweight, Standard or Advanced), and records any exception to a rule with an owner and an expiry the check enforces.
- **Projects stay current.** Each project records its playbook version and adapters, and a consistency sweep upgrades it, merging around your own changes.

```mermaid
flowchart LR
  idea["Idea"] --> code["Agent: branch,<br/>code, tests, docs"] --> pr["Draft PR<br/>checks pass"] --> merge["You merge<br/>→ staging"] --> rel["You: Release<br/>→ production"]
  classDef you fill:#FAEEDA,stroke:#854F0B,color:#412402
  classDef agent fill:#EEEDFE,stroke:#534AB7,color:#26215C
  class merge,rel you
  class idea,code,pr agent
```

## How it's built

```mermaid
flowchart TB
  core["core/<br/>universal standards, no tool names"] --> skills["skills/<br/>procedures + skill.json contracts"]
  skills --> adapters["adapters/<br/>stack · ci · ai"]
  adapters --> project["a project<br/>.playbook.json + AGENTS.md"]
  index["index.json<br/>Level 0: find what a task needs"] -.-> skills
  schemas["schemas/<br/>JSON Schemas for every contract"] -.-> skills
```

A project can narrow or extend the layers above it, but never edits their files. An upgrade replaces the playbook's files and merges around the project's own.

## Initialize protections before choosing a stack

Download `jpao` for your platform from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest) and verify it ([bootstrap guide](BOOTSTRAP.md)). It's one program for Linux and macOS with nothing else to install. Then, in a terminal:

```sh
jpao init /path/to/repository --github
```

It inspects the repository, recommends Foundation, Moderate or Advanced, shows every file it will add, and installs only when you press **i**. It keeps a private receipt so you can undo. Agents use the same program non-interactively: preview with `--json`, then repeat with `--approve PLAN_ID` after you agree. GitHub protections are a separate, explicit step. Existing scaffolded projects keep their stack-specific upgrade path.

## Quick start for a new application

1. **Get the skills (Claude):** download the `.skill` files from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest) and add them in Claude's skills settings. With another agent, point it at [`adapters/ai/generic/README.md`](adapters/ai/generic/README.md).
2. **Start a project:** ask the agent to *"start a new project called Acme at acme.app"*, or run the stack adapter's scaffold yourself:
   ```sh
   git clone https://github.com/JPAO25/JPAODevelopment
   JPAODevelopment/adapters/stack/cloudflare-supabase/new-project.sh ~/dev/acme "Acme" acme.app <github-owner> acme-bot
   ```
   The new repo passes all its checks straight away. Then follow the adapter's Day 1 and Day 2 steps.
3. **Work:** describe what you want built. The agent opens draft PRs, you merge, and say *"I'm releasing"* when it's time to ship.

## The skills

| Skill | Loads when | What it does |
|---|---|---|
| [`project-playbook`](skills/project-playbook/) | Any change in a repo that follows the playbook | The entry point to the standards in `core/`, the context levels, and which file to read for which job |
| [`new-project`](skills/new-project/) | Starting a new project | Scaffolds the repo from a stack adapter and takes it to its first Release |
| [`apply-migration`](skills/apply-migration/) | A migration merged, or "I'm releasing" | Applies and proves a migration on staging or production |
| [`release`](skills/release/) | Releasing, versions, rolling back | The owner-only Release, semantic versions, the changelog, rollback |
| [`production-incident`](skills/production-incident/) | Production is down or wrong | Live-site check first, smallest undo, recovery, postmortem |
| [`consistency-sweep`](skills/consistency-sweep/) | Docs drift, or a new playbook version | Docs, diagrams and tests against reality, plus the playbook upgrade, in one PR |
| [`adr-review`](skills/adr-review/) | An ADR is drafted, before the owner accepts it | Blind reviews in separate sessions, a resolver on the strongest model, up to three rounds, requirements drafted from its rules, one ADR ready to approve |
| [`independent-review`](skills/independent-review/) | Before building anything big, and before a PR is marked ready | SRE, developer, database, security and UI/UX reviews of a design; a diff-only review of a pull request |
| [`close-out`](skills/close-out/) | After a decision's PR merges | Definition of done, the check by hand against real outside systems, the delivery record: Implemented vs Verified |
| [`assess-codebase`](skills/assess-codebase/) | Onboarding an existing repo, or before a big change | An evidence-backed map, the gap to the playbook, a recommended profile and a backlog |
| [`decompose-requirements`](skills/decompose-requirements/) | Work described as an outcome, or an ADR's rules | Requirements with checkable acceptance criteria, cut into one-PR tasks |
| [`plan-implementation`](skills/plan-implementation/) | Ready requirements, more than one small PR | The design-to-build table, the order of PRs, rollback, risks |
| [`test-generation`](skills/test-generation/) | A criterion needs a test, or before a bug fix | Tests that fail before and pass after, for the right reason |
| [`validate-acceptance`](skills/validate-acceptance/) | Before calling a requirement Done | Each criterion Met, Unproven or Failed from evidence on `main` |
| [`security-assessment`](skills/security-assessment/) | Before a busy season or sensitive data | Threat model, baseline table, attack log, rated findings with deadlines |
| [`ux-review`](skills/ux-review/) | A new or changed page or flow | Task walk-throughs, WCAG 2.2 AA, design-system and words findings |
| [`performance-review`](skills/performance-review/) | Something is slow | Measure, find the bottleneck, the smallest change, measure again, guard it |
| [`tech-debt-review`](skills/tech-debt-review/) | An area keeps slowing changes | Debt found from evidence, priced by cost of keeping it, the register updated |
| [`status-report`](skills/status-report/) | Where do things stand | Shipped, in progress, blocked, risks and numbers, ending with What's left |

**Workflows** chain the skills end to end, with their gates: [`workflows/`](workflows/) has eleven, from new-project initialization and existing-project onboarding to feature development, release and lessons-learned integration.

Each skill folder holds a tool-free `SKILL.md` and its contract, `skill.json`.

## The adapters

| Adapter | What it carries |
|---|---|
| [`stack/cloudflare-supabase`](adapters/stack/cloudflare-supabase/) | A static site on Cloudflare Workers with Supabase, Node 20+ and no npm dependencies: the scaffold, templates, per-skill steps and runbooks. The default stack |
| [`stack/python-service`](adapters/stack/python-service/) | An HTTP JSON service on the Python standard library, with the playbook's guards written in `unittest` |
| [`stack/agent-bot`](adapters/stack/agent-bot/) | A scheduled agent or bot on Node: an allowlisted fetch guard, budgets, a kill switch, and an empty run that fails |
| [`ci/github-actions`](adapters/ci/github-actions/) | GitHub Actions workflows and their cost rules, GitHub Issues as the tracker, rulesets and the bot |
| [`ai/claude`](adapters/ai/claude/) | Skills packaging, `CLAUDE.md`, commit identity, status notes in a Claude Project |
| [`ai/codex`](adapters/ai/codex/) | OpenAI Codex, which reads `AGENTS.md` natively; the playbook checked out beside the project |
| [`ai/generic`](adapters/ai/generic/) | Any agent without a skills system: read `AGENTS.md` and `index.json`, load by level |

## In this repository

| Path | What it is |
|---|---|
| [`docs/how-it-works.md`](docs/how-it-works.md) | The guide for developers adopting the playbook |
| [`docs/definition-of-success.md`](docs/definition-of-success.md) | Each success criterion of the playbook, and the check that proves it |
| [`docs/agent-trial.md`](docs/agent-trial.md) | The cold-start trial that proves the playbook on another AI platform, and its results |
| [`docs/adr/`](docs/adr/) | Decisions about the playbook itself, starting with ADR-0001: the plan from the five-role SDLC review |
| [ADR-0005](docs/adr/0005-project-independent-initialization.md) (design under review) | Initialize any repository and choose protections by risk. [Assessment and tier matrix](docs/research/2026-12-16-project-independent-initialization.md) · [Draft requirements](docs/requirements/REQ-005-project-independent-initialization.md) |
| [ADR-0006](docs/adr/0006-rust-engine.md) (accepted) | Move the Playbook Engine to Rust and ship one `jpao` program. [Criteria](docs/requirements/REQ-006-rust-engine.md) |
| [ADR-0007](docs/adr/0007-owner-onboarding.md) (accepted) | Install with an explicit confirmation of the plan, not signing keys |
| [`docs/requirements/`](docs/requirements/) | The requirements those decisions create, one per release, each with acceptance criteria |
| [`engine/`](engine/) | The Rust Playbook Engine behind `jpao`, the project checker it installs, and the recorded reference its results are held to |
| [`terminal/`](terminal/) | The `jpao` program: the installer screens, with the engine built in |
| [`core/`](core/) | The universal standards |
| [`skills/`](skills/) | The nineteen skills and their contracts. Changelog: [`skills/project-playbook/CHANGELOG.md`](skills/project-playbook/CHANGELOG.md) |
| [`adapters/`](adapters/) | Stack, CI and AI-platform adapters; [`adapters/common/`](adapters/common/README.md) holds the templates and scaffold every stack shares |
| [`index.json`](index.json) | Level 0: every skill, standard and adapter in one line each |
| [`workflows/`](workflows/) | Eleven end-to-end workflows that chain the skills, with their gates |
| [`profiles/`](profiles/) | The three adoption profiles: their skills and gates |
| [`schemas/`](schemas/) | JSON Schemas for skills, workflows, profiles, the index and a project's `.playbook.json` |
| [`adapters/stack/cloudflare-supabase/diagrams/code-to-production.html`](adapters/stack/cloudflare-supabase/diagrams/code-to-production.html) | The full picture of how code reaches production on the default stack (download and open in a browser) |
| [`scripts/selftest.sh`](scripts/selftest.sh) | The playbook's own check: versions, links, contracts, tool-free core, a fresh scaffold passing its checks |
| [`scripts/validate.py`](scripts/validate.py) | Validates the contracts and the tool-free rule, with no dependencies |
| [`scripts/package.sh`](scripts/package.sh) | Builds the `.skill` files into `dist/` |
| [`AGENTS.md`](AGENTS.md) | Rules for changing the playbook (for people and for agents) |

## Projects that inspired the playbook

These projects shaped the practices here. The skills and the core stay project-independent and describe each lesson as coming "from a past project"; this is the only place the projects are named.

| Project | What it is |
|---|---|
| **Agent Repository** | A shared library of reusable agents and their instructions |
| **Agent Harness** | A runtime that runs, constrains and observes agents |
| **Cybersecurity agentic framework** | Agents for security testing, vulnerability validation, threat detection and remediation |
| **Financial Assistant** | An assistant that works with financial data and decisions |
| **Event data-scraping bots** | Bots that collect event listings from outside sources |
| **Event Management app** | An app for planning and running events |
| **Drone Modeling and Simulation** | Modeling and simulation of drone systems |

## Changing the playbook

Fork it to make it yours, or suggest changes here (see [`CONTRIBUTING.md`](CONTRIBUTING.md)).
- **Each change:** a pull request against `main` that adds its lines under `## Unreleased` in the changelog, including what projects must do after upgrading. It doesn't change `VERSION`.
- **Making a version:** once related work has merged, one release pull request bumps every `VERSION` file and turns `## Unreleased` into the version's section (`AGENTS.md`, "Releasing a playbook version").
- **Checking it:** run `./scripts/selftest.sh`.
- **Publishing it:** after the merge, the owner runs **Actions → Release**.

Report security problems privately: [`SECURITY.md`](SECURITY.md).

## License

[MIT](LICENSE) © 2026 JPAO25. Projects you scaffold are yours to license as you like.
