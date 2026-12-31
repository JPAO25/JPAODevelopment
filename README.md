<p align="center"><img src=".github/assets/logo.png" width="200" alt="The JPAODevelopment logo: a brushed-metal JP monogram"></p>

# JPAODevelopment

**A playbook that turns an AI coding agent into a careful teammate.** The agent writes the code, the tests and the docs. You make the calls: what to build, what to merge, when to release. The playbook makes sure the boring-but-important parts (security checks, reviews, a way back when something breaks) happen every time, on every project, without you having to remember them.

It's free, it works with Claude, Codex or any other agent, and you can try it on a repository you already have in about five minutes.

## Try it in five minutes

**1. Get `jpao`.** It's one program for macOS and Linux, with nothing else to install. Download the file for your computer from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest), then check it's genuine and put it on your PATH ([how](BOOTSTRAP.md#get-jpao-and-check-its-genuine)).

**2. Point it at any project folder,** even an empty one:

```sh
jpao init ~/code/my-project
```

**3. Read what it found, then decide.** `jpao` looks at your project (without running any of its code) and picks how careful to be:

| If your project is… | It recommends | You get |
|---|---|---|
| Personal notes, a prototype, a static page | **Foundation** | A local check, rules for the agent (`AGENTS.md`), a security policy. 9 files |
| A service with user accounts or personal data | **Moderate** | Foundation, plus requirements, a risk register and an operations page |
| Something that moves money, holds health records or runs privileged agents | **Advanced** | Moderate, plus ownership and review records. 17 files with CI |

It shows every file before writing anything. Press **i** to install, **v** to read the files first, or **Esc** to walk away with nothing changed. If you change your mind later, the undo command is printed when it finishes.

That's it: your project now has rules the agent follows and a check that proves they hold. Add `--github` to get a CI workflow too, and see [what each file is for](BOOTSTRAP.md).

> **Why "how careful"?** A recipe site and a payments service shouldn't carry the same paperwork. `jpao` reads the signals (a database, sign-in, payments, deployment files) and sets a minimum. You can always choose stricter, never looser.

## How it works

Three ideas carry the whole playbook:

- **You decide; the agent does the work.** It branches, codes, tests and opens a pull request. You review and merge. Only you press Release.
- **Rules are tests.** "Don't commit secrets" or "every change needs a test" isn't advice here: it's a check that fails the build.
- **Risk decides how strict.** Every action has a level, from "go ahead" to "ask the owner first", and the agent acts alone only where the level allows.

```mermaid
flowchart LR
  idea["Your idea"] --> code["Agent: branch,<br/>code, tests, docs"] --> pr["Pull request<br/>checks pass"] --> merge["You merge<br/>→ staging"] --> rel["You: Release<br/>→ production"]
  classDef you fill:#FAEEDA,stroke:#854F0B,color:#412402
  classDef agent fill:#EEEDFE,stroke:#534AB7,color:#26215C
  class merge,rel you
  class idea,code,pr agent
```

## Where to go next

| I want to… | Do this |
|---|---|
| **Protect a project I already have** | `jpao init` as above, then [the bootstrap guide](BOOTSTRAP.md) for GitHub protections and release checks |
| **Start a brand-new app the right way** | Ask your agent to *"start a new project called Acme at acme.app"* with the [skills](#the-skills) installed, or run a stack's scaffold yourself ([below](#start-a-new-app-from-a-stack)) |
| **Use it with Claude** | Download the `.skill` files from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest), [check them](BOOTSTRAP.md#check-a-skill-file-before-you-add-it) and add them in Claude's skills settings |
| **Use it with Codex or another agent** | Point the agent at [`adapters/ai/generic/README.md`](adapters/ai/generic/README.md). It reads `AGENTS.md` and loads only what each task needs |
| **Understand the whole system** | [How it works](docs/how-it-works.md): setup, what to say for each kind of work, and how to make the playbook your own |
| **Make it mine** | Fork it. Every rule lives in plain Markdown in [`core/`](core/), and [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how changes are checked |

### Start a new app from a stack

A stack gives a new project working code, tests, CI and a path to production from the first commit. There are three:

```sh
git clone https://github.com/JPAO25/JPAODevelopment
JPAODevelopment/adapters/stack/cloudflare-supabase/new-project.sh ~/dev/acme "Acme" acme.app <github-owner> acme-bot
```

The new repository passes all its checks straight away. Swap `cloudflare-supabase` for `python-service` or `agent-bot`, and follow that stack's README for Day 1 and Day 2.

| Stack | Builds |
|---|---|
| [`cloudflare-supabase`](adapters/stack/cloudflare-supabase/) | A website on Cloudflare Workers with a Supabase database, no npm dependencies. The default |
| [`python-service`](adapters/stack/python-service/) | An HTTP JSON service on Python's standard library |
| [`agent-bot`](adapters/stack/agent-bot/) | A scheduled agent or bot, with a fetch allowlist, budgets and a kill switch |

## What makes it different

- **Staging before users.** Every merge deploys a private copy. Release refuses unless it passed a browser test, the databases match and no Critical or High risk is open.
- **Merged isn't proven.** A decision that depends on an outside system counts as Verified only after a short check by hand against the real thing.
- **Every change has a reason on file.** Requirements carry acceptance criteria, and "done" is computed from evidence, never ticked by hand.
- **Fail loud inside, fail safe outside.** Errors aren't swallowed, and a check that didn't run never counts as passed.
- **Projects stay current.** A newer playbook upgrades a project by merging around its own changes, and shows what it can't merge.
- **No lock-in.** The standards name no tool or vendor. Adapters carry the specifics for each stack, CI system and AI platform.

## The skills

Skills are procedures an agent loads when a task calls for them: say *"I'm releasing"* and it loads **release**. Each one is a plain `SKILL.md` plus a contract (`skill.json`) saying what it reads, produces and checks.

<details>
<summary><b>All twenty-one skills</b></summary>

| Skill | Loads when | What it does |
|---|---|---|
| [`project-playbook`](skills/project-playbook/) | Any change in a repo that follows the playbook | The entry point: which standard to read for which job |
| [`new-project`](skills/new-project/) | Starting a new project | Protects a repository with `jpao`, or scaffolds an app from a stack and takes it to its first Release |
| [`apply-migration`](skills/apply-migration/) | A migration merged, or "I'm releasing" | Applies and proves a database migration on staging or production |
| [`release`](skills/release/) | Releasing, versions, rolling back | The owner-only Release, versions, the changelog, rollback |
| [`production-incident`](skills/production-incident/) | Production is down or wrong | Live-site check first, smallest undo, recovery, postmortem |
| [`consistency-sweep`](skills/consistency-sweep/) | Docs drift, or a new playbook version | Docs, ADRs, diagrams and tests against reality, plus the playbook upgrade in its own PR |
| [`adr-review`](skills/adr-review/) | A decision is hard to undo | Drafts the record, then independent reviews in separate sessions until it's ready to approve |
| [`independent-review`](skills/independent-review/) | Before building anything big | SRE, developer, database, security, financial and UX reviews of the design; re-derives a stated figure |
| [`code-review`](skills/code-review/) | Before a pull request is ready | Bugs, broken callers, fit, unused code, cost, security and tests, as deep as the risk calls for |
| [`skill-review`](skills/skill-review/) | A skill gave a bad result, changed, or is due | Assesses, benchmarks and improves the skills themselves |
| [`close-out`](skills/close-out/) | After a decision's PR merges | Definition of done, the check by hand, Implemented vs Verified |
| [`assess-codebase`](skills/assess-codebase/) | Onboarding an existing repo | An evidence-backed map, the gap to the playbook, a backlog |
| [`decompose-requirements`](skills/decompose-requirements/) | Work described as an outcome | Requirements with checkable criteria and their proof |
| [`plan-implementation`](skills/plan-implementation/) | Ready requirements, more than one small PR | The order of PRs, rollback, risks |
| [`test-generation`](skills/test-generation/) | A criterion needs a test, or before a bug fix | Tests that fail before and pass after, for the right reason |
| [`validate-acceptance`](skills/validate-acceptance/) | Before calling a requirement Done | Each criterion Met, Unproven or Failed, from evidence |
| [`security-assessment`](skills/security-assessment/) | Before a busy season or sensitive data | Threat model, findings with severity and deadlines |
| [`ux-review`](skills/ux-review/) | A new or changed page or flow | Task walk-throughs, WCAG 2.2 AA, design-system findings |
| [`performance-review`](skills/performance-review/) | Something is slow | Assess only, or fix: measure, change, measure again, guard it |
| [`tech-debt-review`](skills/tech-debt-review/) | An area keeps slowing changes | Debt priced by what it costs to keep, and an order to pay it back |
| [`status-report`](skills/status-report/) | Where do things stand? | Shipped, in progress, blocked, risks, and what's left |

[`workflows/`](workflows/) chains them end to end, with approval gates: eleven workflows, from onboarding an existing project to feature development, release and lessons learned.

</details>

## In this repository

<details>
<summary><b>Every folder and the decisions behind them</b></summary>

| Path | What it is |
|---|---|
| [`core/`](core/) | The universal standards, in plain Markdown, naming no tool or vendor |
| [`skills/`](skills/) | The twenty-one skills and their contracts. Changelog: [`skills/project-playbook/CHANGELOG.md`](skills/project-playbook/CHANGELOG.md) |
| [`evals/`](evals/) | Cases that show whether each skill triggers when it should and helps |
| [`workflows/`](workflows/) | Eleven workflows that chain the skills, with their gates |
| [`profiles/`](profiles/) | The three tiers: Foundation, Moderate and Advanced (stored as `lightweight`, `standard` and `advanced`) |
| [`adapters/`](adapters/) | How the core runs on each stack, CI system and AI platform; [`adapters/common/`](adapters/common/README.md) holds what every stack shares |
| [`engine/`](engine/) | The Rust engine behind `jpao`, the project checker it installs, and the recorded results it's held to |
| [`terminal/`](terminal/) | The `jpao` program: the installer screens, with the engine built in |
| [`schemas/`](schemas/) | JSON Schemas for every contract and a project's `.playbook.json` |
| [`index.json`](index.json) | Every skill, standard and adapter in one line each, so an agent finds what a task needs |
| [`docs/`](docs/) | [How it works](docs/how-it-works.md), the [definition of success](docs/definition-of-success.md) and the [agent trial](docs/agent-trial.md) |
| [`docs/adr/`](docs/adr/) | Decisions about the playbook itself, and the [delivery record](docs/adr/delivery-record.md) of what's built and proven |
| [ADR-0001](docs/adr/0001-sdlc-practices-from-five-role-review.md) | The plan from a five-role review of the development lifecycle |
| [ADR-0002](docs/adr/0002-agent-limits-in-code.md) | Agent limits: reach, config and code host |
| [ADR-0004](docs/adr/0004-checkable-architecture.md) | Architecture, platform settings and delivery measures that can be checked |
| [ADR-0005](docs/adr/0005-project-independent-initialization.md) | Protect any repository, with protections chosen by risk |
| [ADR-0006](docs/adr/0006-rust-engine.md) | One `jpao` program, with a Rust engine |
| [ADR-0007](docs/adr/0007-owner-onboarding.md) | Install with a plain confirmation, no signing keys |
| [ADR-0008](docs/adr/0008-governed-skills.md) | Skills are reviewed, benchmarked and registered |
| [`scripts/`](scripts/) | The playbook's own checks (`selftest.sh`, `validate.py`) and packaging (`package.sh`) |
| [`AGENTS.md`](AGENTS.md) | Rules for changing the playbook, for people and agents alike |

</details>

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

## Contributing

Ideas and fixes are welcome: open an issue first for anything bigger than a typo, then follow [`CONTRIBUTING.md`](CONTRIBUTING.md). Every change runs `./scripts/selftest.sh`, which scaffolds fresh projects from every stack and checks they pass. Report security problems privately: [`SECURITY.md`](SECURITY.md).

## License

[MIT](LICENSE) © 2026 JPAO25. Projects you create with it are yours to license as you like.
