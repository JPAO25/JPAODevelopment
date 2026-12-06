# Project playbook v1.4.0

A reusable, project-independent way of designing, building, checking and shipping software, as a family of skills. This skill holds the standards. The procedures are separate skills, so each loads only when its moment comes. `SKILL.md` is Claude's entry point; this page is for people.

## The family

| Skill | What it is | Files |
|---|---|---|
| **project-playbook** | The standards and the non-procedure runbooks | this folder |
| **new-project** | Scaffolds a repo and takes it to its first Release | `new-project.sh`, `scaffold.mjs`, `files.json`, `VERSION`, `templates/` |
| **apply-migration** | Apply and prove a migration on staging or production | `SKILL.md` |
| **release** | Release, version, roll back | `SKILL.md` |
| **production-incident** | Production broken: smallest undo, recovery, postmortem | `SKILL.md` |
| **consistency-sweep** | Docs, diagrams, tests **and playbook drift**: one PR | `SKILL.md`, `scripts/links.py` |
| **independent-review** | SRE, developer, database, security and UI reviews before building; diff-only review of a pull request; re-derivation of a test result | `SKILL.md` |
| **close-out** | After a decision merges: definition of done, the check by hand, the delivery record | `SKILL.md` |

## In this folder

| File | What it holds |
|---|---|
| [`SKILL.md`](SKILL.md) | The ten rules, the family, and which file to read for which job |
| [`CHANGELOG.md`](CHANGELOG.md) | One section per playbook version, with what projects must do after upgrading |
| [`VERSION`](VERSION) | The family's version (new-project carries the same number) |
| [`principles.md`](principles.md) | The thirteen principles under every rule, and what enforces each |
| [`communication.md`](communication.md) | How the owner communicates and how work is reported |
| [`tech-stack.md`](tech-stack.md) | The stack, why each part was chosen, and what was declined |
| [`validation.md`](validation.md) | What's checked, by what, and when; how to write a guard test |
| [`process/sdlc.md`](process/sdlc.md) | The one path every change takes |
| [`process/roles-and-go-aheads.md`](process/roles-and-go-aheads.md) | Who decides what, and which words count as a go-ahead |
| [`process/sop-pull-request.md`](process/sop-pull-request.md) | SOP: one pull request, start to merge |
| [`process/sop-versioning-and-changelog.md`](process/sop-versioning-and-changelog.md) | SOP: a project's versions and changelog |
| [`process/sop-ci-and-cost.md`](process/sop-ci-and-cost.md) | SOP: workflow rules and saving Actions minutes |
| [`process/decisions-and-reviews.md`](process/decisions-and-reviews.md) | ADRs, Implemented vs Verified, the delivery record, reviews, declined options |
| [`process/documentation-standard.md`](process/documentation-standard.md) | Which docs exist, current vs historical, diagrams |
| [`process/requirements-and-traceability.md`](process/requirements-and-traceability.md) | Charter, requirements and acceptance criteria, Definition of Ready, decision rights, escalations, RAID log |
| [`process/fail-loud-and-observability.md`](process/fail-loud-and-observability.md) | Fail closed, fail loud, fail safe; logs, health and signals; severity levels |
| [`process/scaling-and-measurement.md`](process/scaling-and-measurement.md) | Small batches, records that don't collide, flow, metrics, cost guardrails, lessons, anti-patterns |
| [`process/work-tracking.md`](process/work-tracking.md) | One tracker with labels, closing on evidence, the decision log, the "What's left" block, what a session can't do |
| [`process/evidence-and-claims.md`](process/evidence-and-claims.md) | For products that state numbers: tests planned first, re-derivation, the model register, change triggers, figures shown with their evidence |
| [`process/agent-teams.md`](process/agent-teams.md) | Running a team of AI agents: roles, flow, handoff contracts, context and cost |
| [`process/playbook-versions.md`](process/playbook-versions.md) | `.playbook.json`, sync and seed files, upgrading a project, changing the playbook |
| [`design/design-system-standard.md`](design/design-system-standard.md) | Tokens, page identities, shared components, words |
| [`design/ux-and-accessibility.md`](design/ux-and-accessibility.md) | UX rules, accessibility, mockups and the UI review |
| [`security/security-baseline.md`](security/security-baseline.md) | The baseline rules, findings and data protection, and how each is enforced |
| [`runbooks/staging-environment.md`](runbooks/staging-environment.md) | Setting up staging without endangering production |
| [`runbooks/untrusted-data-pipeline.md`](runbooks/untrusted-data-pipeline.md) | Scheduled AI or scraping jobs: guard, gate, kill switches |
| [`runbooks/test-datasets.md`](runbooks/test-datasets.md) | Test data: one job per store, the registry, checksums, the mirror, verify before use |
| [`runbooks/secrets-rotation.md`](runbooks/secrets-rotation.md) | Where secrets live and how to rotate them |
| [`diagrams/code-to-production.html`](diagrams/code-to-production.html) | The visual of the path to production (and `.mmd` for repos) |

## How a project stays current

1. **new-project** scaffolds the repo and writes `.playbook.json`: the version, plus a record of every file it copied.
2. You work as usual. Seed files (`src/`, config, docs index…) are yours. Playbook-owned files (guards, workflows, runbooks, `AGENTS.md`) change only when the project truly differs, and project rules go in `AGENTS.md`'s `## This project` section.
3. When a new playbook version is out, the **consistency-sweep** runs `playbook-drift.mjs`. It applies the safe upgrades, merges three ways where both sides changed, and leaves only true conflicts for a hand merge. The result is one PR: "Playbook vX.Y.Z".

## Where the rules come from

Every rule was learned on a real production project: from incidents ("check production first"), cost ("draft PRs"), surprises ("nothing applies migrations by itself") and security reviews ("a convenient default left in place"). Each one is kept because a test, a skill or a checklist item now stops the same mistake from happening again.
