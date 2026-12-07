---
name: project-playbook
description: The owner's standards for building and shipping software (v3.0): principles, the delivery path, go-aheads and risk tiers, adoption profiles and exceptions, context loading, requirements and traceability, work tracking, evidence for stated figures, security baseline, fail-loud operations, design system, validation, docs, CI, scaling and measurement, agent teams and how to report. Use for any change in a repo that follows the playbook, or a question about how work is done.
---

# Project playbook v3.0.0

The owner's standard way to build, check and ship software, with agents doing most of the work under the owner's go-aheads. This skill holds the **standards**. The step-by-step **procedures** are separate skills, so each loads exactly when its moment comes.

The playbook has three layers. The **universal core** (`core/`) names no tool, vendor or AI platform. **Adapters** (`adapters/stack/<stack>/`, `adapters/ci/<ci>/`, `adapters/ai/<ai>/`) say how the core is carried out on one stack, CI system or AI platform. The **project** chooses its adoption profile (Lightweight, Standard or Advanced) and its adapters in `.playbook.json`, records any exception to a rule there with an expiry, and keeps its own rules in `AGENTS.md`. All paths below are under this skill's base directory when it's packaged, or the playbook's repository otherwise. `index.json` lists everything in one line each.

## The family

| Skill | Loads when |
|---|---|
| **project-playbook** (this one) | Any change in a repo that follows the playbook; questions about how work is done |
| **new-project** | Starting a new project or repo: scaffolds it and takes it to its first Release |
| **apply-migration** | A migration PR merged (staging), or the owner says he's releasing (production) |
| **release** | Releasing, versions, rolling back, a Release that fails |
| **production-incident** | Production down or wrong, a health or smoke alert, a security worry |
| **consistency-sweep** | Docs, diagrams and tests drift, and **upgrading a repo to a newer playbook** |
| **adr-review** | An ADR is drafted: blind reviews, resolution rounds and its requirements, ready for the owner to approve |
| **independent-review** | Before building anything big or hard to undo, and the diff-only review of a pull request before it's marked ready |
| **close-out** | After a decision's pull request merges: definition of done, the check by hand, the delivery record |
| **assess-codebase** | Onboarding an existing repository, or before a large change to code you haven't read |
| **decompose-requirements** | Work described as an outcome: requirements with checkable criteria, cut into tasks |
| **plan-implementation** | Ready requirements bigger than one small pull request: the order, the proof, the rollback |
| **test-generation** | A criterion names a test that doesn't exist, or before fixing a bug |
| **validate-acceptance** | Before calling a requirement Done: its status computed from evidence on `main` |
| **security-assessment** | Before a busy season, after a change to who can reach what, or before handling sensitive data |
| **ux-review** | Before building or changing a page or flow, or when users are confused |
| **performance-review** | Something is slow, or before raising a budget |
| **tech-debt-review** | Changes in an area keep getting slower, or before planning a quarter |
| **status-report** | Where things stand, from the tracker, the repository and CI |

**Workflows** (`workflows/*.json`) chain these skills end to end: new-project initialization, existing-project onboarding, feature development, bug resolution, architecture modernization, security remediation, UX improvement, tech-debt reduction, software release, project health assessment, and lessons-learned integration. Each names its entry criteria, its steps by skill ID, what may run in parallel, its decision points and approval gates, and when it's complete. Pick the workflow from `index.json`, then load each skill as its step comes.

Each skill has a contract beside it, `skill.json`: its purpose, triggers, inputs, the context it needs, outputs, validation, guardrails with its highest risk tier, escalation, the skills it composes with, and the adapters that supply its tool-specific steps.

A repository made with new-project carries the essentials in its own `AGENTS.md` (loaded in every session there) and records its playbook version, profile and adapters in `.playbook.json`. If the repo's rules and this skill differ, the repo's `## This project` section wins for that project. Anything else that differs is drift for the sweep to fix.

## Load only what the task needs

| Level | Load | When |
|---|---|---|
| 0 | `index.json` | Always first: find the one skill, standard or adapter the task needs |
| 1 | `core/principles.md` and the standards the task touches | Before any change |
| 2 | One skill's `SKILL.md` and `skill.json` | When its trigger fires |
| 3 | The project's `.playbook.json`, `AGENTS.md`, and the ADRs and requirements the skill's `context` names | Before changing the project |
| 4 | The files the change touches and their direct dependents | While building |

Go to the next level only when a dependency, uncertainty, risk or the task's size calls for it. The budgets and the rules for going deeper are in `core/process/context-loading.md`.

## The ten rules that matter most

They rest on thirteen principles, each with what enforces it: `core/principles.md`.

1. **The owner decides; you prepare.** Anything that changes behaviour, security, cost, an ADR's status or a live system needs the owner's go-ahead in the session. A merge is a go-ahead for staging only. "I'm releasing" is the go-ahead for production. Every action has a risk tier, T0 to T3. See `core/process/roles-and-go-aheads.md`.
2. **Every change takes the same path:** a branch, the check passing locally, a **draft** PR marked ready when done, a merge (staging deploys), any manual step outside the code host, then the owner's Release to production. See `core/process/sdlc.md`.
3. **Rules are enforced by tests, not memory.** If a rule can be checked, a test in the check checks it. Before you trust a new guard test, break the rule once and see the test fail. See `core/validation.md`.
4. **Secure by default.** Nothing is public by default. Every public endpoint limits each caller. Secrets live in a vault. Escape all HTML. Use a strict CSP. Workflows are read-only by default and every third-party step is pinned to a commit. See `core/security/security-baseline.md`.
5. **After any change to a live system, check production first,** whatever environment the change was meant for (the **production-incident** skill, step 0).
6. **Nothing applies itself.** Migrations, function deploys and settings are manual steps. Each one gets proved afterwards and recorded in the PR (the **apply-migration** skill).
7. **Docs change with the code.** Diagrams, the docs index, the changelog line and the risk register are updated in the same PR. Current docs get fixed. Historical docs are never rewritten. See `core/process/documentation-standard.md`.
8. **Decisions are written down and closed out:** an ADR for anything hard to undo, and "Declined by the owner, don't propose again" for options turned down. Merged is Implemented; a decision that depends on an outside system is Verified only when its check by hand passes, and the delivery record shows which is which (the **close-out** skill). See `core/process/decisions-and-reviews.md`.
9. **Nothing grades itself.** Independent reviews come before building big things, and a reviewer that sees only the diff checks every PR that changes behaviour, security, data or a workflow (the **independent-review** skill).
10. **Write for the owner:** plain words, the outcome first, evidence you read in this session and where it was checked, and a **What's left** block drawn from the tracker, with decisions under "Needs you". Open work lives in one tracker and closes only on evidence. See `core/communication.md` and `core/process/work-tracking.md`.

## Which file for which job

| Task | Read |
|---|---|
| The principles behind every rule, and what enforces each | `core/principles.md` |
| Any code change | `core/process/sdlc.md`, `core/process/sop-pull-request.md` |
| What the agent may do alone, and what needs a go-ahead | `core/process/roles-and-go-aheads.md` (risk tiers) |
| Which profile a project needs; recording an exception to a rule | `core/process/adoption-profiles.md`, `profiles/` |
| Loading only what a task needs | `core/process/context-loading.md` |
| A lesson worth keeping, in this project or for every project | `core/process/continuous-improvement.md` |
| A charter, a requirement, acceptance criteria, an escalation, the RAID log | `core/process/requirements-and-traceability.md` |
| Errors, retries, alerts, logs, health checks, severity levels | `core/process/fail-loud-and-observability.md` |
| Task size, parallel work, WIP, metrics, cost budgets, lessons | `core/process/scaling-and-measurement.md` |
| A team of AI agents: roles, handoffs, context and cost | `core/process/agent-teams.md` |
| Writing a migration (applying one: **apply-migration**) | `core/security/security-baseline.md` (rules 1–7) |
| Styles, a new page or component | `core/design/design-system-standard.md`, `core/design/ux-and-accessibility.md` |
| Writing code: modules, names, an API, logs, configuration | `core/engineering/` (`coding-and-naming.md`, `api-design.md`, `logging.md`, `configuration.md`) |
| A shortcut taken, or a speed budget | `core/engineering/technical-debt.md`, `core/engineering/performance.md` |
| A dependency, the SBOM, a vulnerability | `core/security/supply-chain.md` |
| Security acceptance criteria; which security tests run when | `core/security/security-testing.md` |
| A CI workflow | `core/process/ci-standard.md`, `core/security/security-baseline.md` (rules 13–16), then the CI adapter |
| The changelog line, which bump | `core/process/sop-versioning-and-changelog.md` |
| What's checked, by what, when; the one-command check | `core/validation.md` |
| A big feature or a hard-to-undo choice | `core/process/decisions-and-reviews.md`, then **adr-review** |
| A decision's PR merged; what's left to prove | `core/process/decisions-and-reviews.md` (Implemented is not Verified), then **close-out** |
| Data from the web, or a scheduled AI job | `core/runbooks/untrusted-data-pipeline.md` |
| Reporting to the owner, or a status note | `core/communication.md` |
| Tracking work: labels, closing on evidence, the decision log, the "What's left" block, what a session can't do | `core/process/work-tracking.md` |
| The product states a number people act on (a probability, a forecast, a score) | `core/process/evidence-and-claims.md` |
| Test data: the registry, checksums, the mirror, where data lives | `core/runbooks/test-datasets.md` |
| A migration that drops, renames or narrows; the schema fingerprint; row-level security | `core/engineering/data-evolution.md` |
| Backups, a restore drill, RPO and RTO | `core/runbooks/backup-and-restore.md` |
| What runs where on this project's stack; staging; rotating a secret | The stack adapter: `adapters/stack/<stack>/tech-stack.md` and its `runbooks/` |
| How this AI platform loads skills, commits and keeps notes | The AI adapter: `adapters/ai/<ai>/README.md` |
| Playbook versions, upgrades, changing the playbook | `core/process/playbook-versions.md`, `CHANGELOG.md` |

## Working as an agent

- Read the repo's `AGENTS.md` first, and the owner's status notes if your platform keeps them (the AI adapter says where). They hold decisions made outside the repo, including declined options.
- Keep a task list for anything with stages. Its last item is checking the work.
- Commit under the author identity your AI adapter names, with the session's attribution lines. Push once, after the check passes. Open PRs as drafts and mark them ready when done.
- Work in progress lives in the tracker (`core/process/work-tracking.md`). Record an owner's decision the same turn: the decision log and the issue it affects.
- Leave a durable status note when work spans sessions or the owner decided something.
- Say where each check ran: this session, staging, or the owner's machine. Ask the owner for what a session can't do (the list in `AGENTS.md` `## This project`).
