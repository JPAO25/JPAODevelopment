# The universal core

The standards every project follows, whatever its stack, CI system or AI platform. Nothing in this folder names a vendor, a tool brand or an AI platform; `scripts/validate.py` fails if it does. How a standard is carried out on a particular stack, CI system or AI platform is in `adapters/`. The skills in `skills/` are the procedures that apply these standards at the moment they matter.

The **project-playbook** skill's `SKILL.md` is an agent's entry point to this folder; this page is for people.

## What's here

| File | What it holds |
|---|---|
| [`principles.md`](principles.md) | The thirteen principles under every rule, and what enforces each |
| [`communication.md`](communication.md) | How the owner communicates and how work is reported |
| [`validation.md`](validation.md) | What's checked, by what and when; the one-command check; how to write a guard test |
| [`process/sdlc.md`](process/sdlc.md) | The one path every change takes, and the Definition of Done |
| [`process/roles-and-go-aheads.md`](process/roles-and-go-aheads.md) | Who decides what, the risk tiers T0–T3, and which words count as a go-ahead |
| [`process/sop-pull-request.md`](process/sop-pull-request.md) | SOP: one pull request, start to merge |
| [`process/sop-versioning-and-changelog.md`](process/sop-versioning-and-changelog.md) | SOP: a project's versions and changelog |
| [`process/ci-standard.md`](process/ci-standard.md) | Secure CI workflows, the standard workflows, and runs as a budget |
| [`process/decisions-and-reviews.md`](process/decisions-and-reviews.md) | ADRs, Implemented vs Verified, the delivery record, reviews, declined options |
| [`process/documentation-standard.md`](process/documentation-standard.md) | Which docs exist, current vs historical, diagrams |
| [`process/requirements-and-traceability.md`](process/requirements-and-traceability.md) | Charter, requirements and acceptance criteria, Definition of Ready, decision rights, escalations, RAID log |
| [`process/quality-attributes.md`](process/quality-attributes.md) | Which quality wins when two conflict, and scenarios with a number as criteria |
| [`process/fail-loud-and-observability.md`](process/fail-loud-and-observability.md) | Fail closed, fail loud, fail safe; logs, health and signals; severity levels |
| [`process/scaling-and-measurement.md`](process/scaling-and-measurement.md) | Small batches, records that don't collide, flow, metrics, cost guardrails, lessons, anti-patterns |
| [`process/work-tracking.md`](process/work-tracking.md) | One tracker, closing on evidence, the decision log, the "What's left" block, what a session can't do |
| [`process/evidence-and-claims.md`](process/evidence-and-claims.md) | For products that state numbers: tests planned first, re-derivation, the model register, change triggers |
| [`process/agent-teams.md`](process/agent-teams.md) | A team of AI agents: roles, flow, handoff contracts, context and cost |
| [`process/playbook-versions.md`](process/playbook-versions.md) | `.playbook.json`, sync and seed files, upgrading a project, changing the playbook |
| [`process/adoption-profiles.md`](process/adoption-profiles.md) | Lightweight, Standard and Advanced; choosing and changing a profile; exceptions that expire |
| [`process/context-loading.md`](process/context-loading.md) | Context Levels 0–4, their size budgets, and when to load more |
| [`process/skill-quality.md`](process/skill-quality.md) | What makes a skill good, when each is reviewed, and its lifecycle |
| [`process/continuous-improvement.md`](process/continuous-improvement.md) | The eight questions after each initiative, and the gate a lesson passes to enter the playbook |
| [`design/design-system-standard.md`](design/design-system-standard.md) | Tokens, page identities, shared components, words |
| [`design/ux-and-accessibility.md`](design/ux-and-accessibility.md) | UX rules, accessibility, mockups and the UI review |
| [`security/security-baseline.md`](security/security-baseline.md) | The baseline rules, findings and data protection, and how each is enforced |
| [`security/supply-chain.md`](security/supply-chain.md) | Dependencies as decisions, pinning, a checked SBOM, scans, vulnerability deadlines |
| [`security/security-testing.md`](security/security-testing.md) | Security acceptance criteria per requirement, and the kinds of security test |
| [`security/ssdf-map.md`](security/ssdf-map.md) | The Secure Software Development Framework mapped to the rules, and what isn't covered |
| [`engineering/coding-and-naming.md`](engineering/coding-and-naming.md) | Module boundaries, small functions, no dead code, naming conventions |
| [`engineering/api-design.md`](engineering/api-design.md) | Contract first, private by default, validated input, stable errors, versioning |
| [`engineering/events-and-webhooks.md`](engineering/events-and-webhooks.md) | Events with stable IDs and versions; signed webhooks, replays, secrets, hostile cases |
| [`engineering/logging.md`](engineering/logging.md) | Structured logs, correlation IDs, levels, no secrets or personal data |
| [`engineering/configuration.md`](engineering/configuration.md) | Per-environment config with the same keys, secrets in stores, safe defaults |
| [`engineering/technical-debt.md`](engineering/technical-debt.md) | The debt register: recorded when taken on, owned, reviewed by a date |
| [`engineering/performance.md`](engineering/performance.md) | Budgets the check enforces; measure before and after |
| [`engineering/ai-features.md`](engineering/ai-features.md) | Features that call a model: versioned prompts, evaluations, untrusted output, caps, a kill switch |
| [`engineering/data-evolution.md`](engineering/data-evolution.md) | Expand then contract, the migration ledger, whole-schema fingerprints, row-level security, trusted release tags |
| [`runbooks/untrusted-data-pipeline.md`](runbooks/untrusted-data-pipeline.md) | Scheduled AI or scraping jobs: guard, gate, kill switches |
| [`runbooks/test-datasets.md`](runbooks/test-datasets.md) | Test data: one job per store, the registry, checksums, the mirror, verify before use |
| [`runbooks/backup-and-restore.md`](runbooks/backup-and-restore.md) | RPO and RTO, the platform's backups first, an encrypted nightly dump as an exception, the restore drill |

## Where the rules come from

Every rule was learned on a real project: from incidents ("check production first"), cost ("draft PRs"), surprises ("nothing applies migrations by itself") and security reviews ("a convenient default left in place"). Each one is kept because a test, a skill or a checklist item now stops the same mistake from happening again.
