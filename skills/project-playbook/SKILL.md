---
name: project-playbook
description: The owner's standards for building and shipping software (v1.4): principles, the delivery path, go-aheads, requirements and traceability, work tracking, evidence for stated figures, security baseline, fail-loud operations, design system, validation, docs, CI cost, scaling and measurement, agent teams and how to report. Use for any change in a repo that follows the playbook, or a question about how work is done.
---

# Project playbook v1.4.0

The owner's standard way to build, check and ship software: a static site on Cloudflare with Supabase behind it, GitHub as the control plane, and agents doing most of the work under the owner's go-aheads. This skill holds the **standards**. The step-by-step **procedures** are separate skills, so each loads exactly when its moment comes.

## The family

| Skill | Loads when |
|---|---|
| **project-playbook** (this one) | Any change in a repo that follows the playbook; questions about how work is done |
| **new-project** | Starting a new project or repo: scaffolds it and takes it to its first Release |
| **apply-migration** | A migration PR merged (staging), or the owner says he's releasing (production) |
| **release** | Releasing, versions, rolling back, a Release that fails |
| **production-incident** | Production down or wrong, a health or smoke alert, a security worry |
| **consistency-sweep** | Docs, diagrams and tests drift, and **upgrading a repo to a newer playbook** |
| **independent-review** | Before building anything big or hard to undo, and the diff-only review of a pull request before it's marked ready |
| **close-out** | After a decision's pull request merges: definition of done, the check by hand, the delivery record |

A repository made with new-project carries the essentials in its own `AGENTS.md` (loaded in every session there) and records its playbook version in `.playbook.json`. If the repo's rules and this skill differ, the repo's `## This project` section wins for that project. Anything else that differs is drift for the sweep to fix.

## The ten rules that matter most

They rest on thirteen principles, each with what enforces it: `principles.md`.

1. **The owner decides; you prepare.** Anything that changes behaviour, security, cost, an ADR's status or a live system needs the owner's go-ahead in the session. A merge is a go-ahead for staging only. "I'm releasing" is the go-ahead for production. See `process/roles-and-go-aheads.md`.
2. **Every change takes the same path:** a branch, `npm run check` passing locally, a **draft** PR marked ready when done, a merge (staging deploys), any manual step outside GitHub, then the owner's Release to production. See `process/sdlc.md`.
3. **Rules are enforced by tests, not memory.** If a rule can be checked, a test in `npm run check` checks it. Before you trust a new guard test, break the rule once and see the test fail. See `validation.md`.
4. **Secure by default.** Nothing is public by default. Every public endpoint limits each caller. Secrets live in a vault. Escape all HTML. Use a strict CSP. Workflows are read-only by default and every action is pinned to a commit SHA. See `security/security-baseline.md`.
5. **After any change to a live system, check production first,** whatever environment the change was meant for (the **production-incident** skill, step 0).
6. **Nothing applies itself.** Migrations, function deploys and settings are manual steps. Each one gets proved afterwards and recorded in the PR (the **apply-migration** skill).
7. **Docs change with the code.** Diagrams, the docs index, the changelog line and the risk register are updated in the same PR. Current docs get fixed. Historical docs are never rewritten. See `process/documentation-standard.md`.
8. **Decisions are written down and closed out:** an ADR for anything hard to undo, and "Declined by the owner, don't propose again" for options turned down. Merged is Implemented; a decision that depends on an outside system is Verified only when its check by hand passes, and the delivery record shows which is which (the **close-out** skill). See `process/decisions-and-reviews.md`.
9. **Nothing grades itself.** Independent reviews come before building big things, and a reviewer that sees only the diff checks every PR that changes behaviour, security, data or a workflow (the **independent-review** skill).
10. **Write for the owner:** plain words, the outcome first, evidence you read in this session and where it was checked, and a **What's left** block drawn from the tracker, with decisions under "Needs you". Open work lives in one tracker and closes only on evidence. See `communication.md` and `process/work-tracking.md`.

## Which file for which job

| Task | Read |
|---|---|
| The principles behind every rule, and what enforces each | `principles.md` |
| Any code change | `process/sdlc.md`, `process/sop-pull-request.md` |
| A charter, a requirement, acceptance criteria, an escalation, the RAID log | `process/requirements-and-traceability.md` |
| Errors, retries, alerts, logs, health checks, severity levels | `process/fail-loud-and-observability.md` |
| Task size, parallel work, WIP, metrics, cost budgets, lessons | `process/scaling-and-measurement.md` |
| A team of AI agents: roles, handoffs, context and cost | `process/agent-teams.md` |
| Writing a migration (applying one: **apply-migration**) | `security/security-baseline.md` (rules 1–7) |
| Styles, a new page or component | `design/design-system-standard.md`, `design/ux-and-accessibility.md` |
| A CI workflow | `process/sop-ci-and-cost.md`, `security/security-baseline.md` (rules 13–16) |
| The changelog line, which bump | `process/sop-versioning-and-changelog.md` |
| What's checked, by what, when | `validation.md` |
| A big feature or a hard-to-undo choice | `process/decisions-and-reviews.md`, then **independent-review** |
| A decision's PR merged; what's left to prove | `process/decisions-and-reviews.md` (Implemented is not Verified), then **close-out** |
| Another stack (Python, a service) | `tech-stack.md` (the check contract on other stacks) |
| Data from the web, or a scheduled AI job | `runbooks/untrusted-data-pipeline.md` |
| Rotating a secret | `runbooks/secrets-rotation.md` |
| Setting up staging | `runbooks/staging-environment.md` |
| Reporting to the owner, or a status note | `communication.md` |
| Tracking work: the issue labels, closing on evidence, the decision log, the "What's left" block, what a session can't do | `process/work-tracking.md` |
| The product states a number people act on (a probability, a forecast, a score) | `process/evidence-and-claims.md` |
| Test data: the registry, checksums, the mirror, where data lives | `runbooks/test-datasets.md` |
| What runs where | `tech-stack.md`, `diagrams/code-to-production.mmd` |
| Playbook versions, upgrades, changing the playbook | `process/playbook-versions.md`, `CHANGELOG.md` |

## Working as an agent

- Read the repo's `AGENTS.md` first, and the owner's project notes (`claude/*-status.md`) if you have them. They hold decisions made outside the repo, including declined options.
- Keep a task list for anything with stages. Its last item is checking the work.
- Commit as `Claude <noreply@anthropic.com>` with the session's attribution lines. Push once, after `npm run check` passes. Open PRs as drafts through the REST API and mark them ready when done.
- Work in progress lives in the tracker (`process/work-tracking.md`). Record an owner's decision the same turn: the decision log and the issue it affects.
- Leave a durable status note in the project when work spans sessions or the owner decided something.
- Say where each check ran: this session, staging, or the owner's machine. Ask the owner for what a session can't do (the list in `AGENTS.md` `## This project`).
