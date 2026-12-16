# Assessment of project-independent initialization

**Date:** 2026-12-16. **Decision:** [ADR-0005](../adr/0005-project-independent-initialization.md). **Proof to collect:** [REQ-005](../requirements/REQ-005-project-independent-initialization.md).

**Limits.** This is a design assessment of the playbook at `2070892` on `main`. The commands, reports and scenarios below are proposals. No target repository was initialized, no live protections were changed and no cold-start result is claimed.

## What makes a quick start hard today?

| Evidence | Effect | Keep or change |
|---|---|---|
| [New project workflow](../../workflows/new-project-initialization.json) and [skill](../../skills/new-project/SKILL.md) | An owner chooses the stack and profile up front. Success includes a first live release. | Add a smaller initialization outcome usable before the first feature. Keep the full workflow for delivery. |
| Launchers for [sites](../../adapters/stack/cloudflare-supabase/new-project.sh), [services](../../adapters/stack/python-service/new-project.sh) and [bots](../../adapters/stack/agent-bot/new-project.sh) | Each takes a target, name, domain, owner and bot. Each runs a stack-specific build or check. | Ask for a value only when an applicable, selected adapter needs it. |
| [Profile policy](../../core/process/adoption-profiles.md) and [project schema](../../schemas/project.schema.json) | Three profiles already describe risk. The project record requires stack, CI and AI adapter identifiers. | Keep the IDs. Extend the contract to represent unknown, absent and multiple capabilities without inventing a stack or requiring a hosted service. |
| [CI adapter](../../adapters/ci/github-actions/README.md) and [site manifest](../../adapters/stack/cloudflare-supabase/files.json) | Workflows ship in stack templates. Even the lightest site profile includes release and smoke workflows. | Put baseline checks behind a common contract. Attach service-specific checks only when applicable. |
| [Assessment skill](../../skills/assess-codebase/SKILL.md), [adoption](../../workflows/existing-project-onboarding.json) and [drift](../../core/process/playbook-versions.md) | Risk-based recommendations, file ownership and three-way upgrades already exist. | Reuse them. Keep discovery read-only and leave building an unfamiliar project to an approved later step. |

## Proposed protection matrix

Each column includes the previous column. “When present” means the capability requires the control. An unknown capability stays unresolved until assessed. Existing stricter requirements survive installation and upgrades.

| Area | Foundation | Moderate | Advanced |
|---|---|---|---|
| Purpose | Exploration and low-consequence work | Products with users or meaningful operational impact | High-consequence systems and privileged automation |
| Repository and CI | One local check, basic CI and protected changes on a supported host, owner merge, agent instructions, version record | Required application checks and documented ownership | Review by path and explicit accountability |
| Security and dependencies | Secret checks, security policy and applicable dependency updates | Full applicable security baseline, dependency checks and risk register | Threat model, supply-chain evidence and independent security review |
| Tests and decisions | Run existing checks, record hard-to-reverse decisions | Test acceptance criteria, trace requirements, review consequential changes and close out decisions | Independent review of every merge and verification of consequential claims |
| Interfaces and storage | Prove migrations whenever present | Document APIs, verify access, data integrity and recovery where relevant | Rehearse recovery and independently verify high-impact data changes |
| Delivery | Owner controls releases | Staging, smoke tests, rollback and health checks for deployed services. Equivalent pre-release verification for other deliverables | Full applicable operational, performance and recovery checks |
| Agents | Owner approval boundaries | Risk-based supervision and records | Role separation, budgets, cost per accepted task and evidence for stated figures |

For a library, a clean install and consumer compatibility test can supply pre-release proof if the approved policy accepts them. A deployed service cannot skip staging just because its adapter is missing. A documentation project with no data store has no migration to prove.

## How a recommendation is made

1. Inspect relevant manifests, configuration, documentation, existing CI and declared deliverables. Scope each observation to a component and distinguish intended, observed, explicitly absent and unknown capabilities.
2. Apply versioned rules to the facts. Choose the highest applicable minimum across components. Real users, personal data or public write access require at least Moderate. Money movement, sensitive health or financial data, consequential decisions and privileged autonomous operations require Advanced. A language or framework alone has no risk floor.
3. State the evidence and confidence separately. Direct, consistent evidence supports high confidence. A plausible inference needs confirmation. Missing or contradictory evidence means low confidence on that fact. Keep the higher credible risk pending clarification. Ask only if a correction would change the tier, controls or permission request.
4. Show what can be verified today, what depends on a future choice and what would trigger reassessment. Require owner approval of the plan. A recommendation alone grants no permissions.

| Input | Recommended result | Why |
|---|---|---|
| Empty directory, no description | Provisional Foundation | Install the baseline and flag unknown purpose before release. |
| Offline reference manual in an unfamiliar format | Foundation | No service or application assumptions. Preserve its publishing process. |
| Public service storing account details, stack undecided | Moderate | The users and data determine risk. Defer specific checks until there is code. |
| Small script that moves funds | Advanced | The consequence of a wrong transfer outweighs size. |
| Mixed repository containing a library and a privileged scheduling agent | Advanced | Apply agent controls to the agent, library checks to the library and the highest minimum to shared changes. |
| Owner describes a static page, configuration suggests payment processing | Provisional Advanced | Ask whether the payment integration is live, planned or an unused example. Do not infer safety from silence. |

## Worked example

> Initialize this repository with the playbook. It will handle sensitive financial records. We haven't picked a stack. Show the proposed changes first.

**Illustrative preview before approval**

| Field | Result |
|---|---|
| Recommendation | Advanced, high confidence in the risk classification |
| Evidence | The owner explicitly described sensitive financial records. Stack and deployment are unknown. |
| Proposed local changes | Project record, agent instructions, local check, requirements, review ownership, risk and recovery templates. No application source. |
| Proposed GitHub changes if connected | Basic CI, then a separate approved settings diff for protected changes after the check runs. |
| Deferred | Language tests, storage and access checks, hosting and deployment checks pending architecture decisions. |
| Decision | Approve the scoped plan, correct a fact or stop with the report only. |

**Illustrative status after local installation**

| Scope | State | Evidence or next action |
|---|---|---|
| Local installation | Complete | File manifest matches the approved plan and the baseline check passed. |
| Host protections | Unverified | Obtain read access or have the owner check the effective rules. |
| Storage safeguards | Deferred | Resolve how records will be stored, then attach verification. |
| Production readiness | Blocked | Host and sensitive-data obligations still lack proof. |

## Proposed implementation boundary

- **One bootstrap guide and CLI.** Resolve a trusted release once, record the exact version and integrity reference, and run locally. A packaged copy can operate offline. No template repository, global agent configuration, always-on service or AI subscription is required.
- **One engine.** Discovery produces scoped facts. Policy produces the minimum profile and applicable control IDs. Planning maps controls to existing checks, optional adapters or deferred work. Applying consumes only the approved plan. Verification reads actual results.
- **Portable control catalog.** Group checks by repository, CI, secrets, dependencies, testing, documentation, requirements, architecture, database, API, deployment, release, observability, resilience, AI governance, risk and review. Each implementation declares the proof it provides. Platform details stay in adapters.
- **One project record.** Extend `.playbook.json` without duplicating the active profile. Retain file modes, hashes, bases, exceptions, opt-ins and pending upgrades. Separate observed facts and recommendation from the owner's selection. Keep generated reports free of raw prompts and secrets. Different targets share no mutable state.

| Proposed CLI operation | Outcome |
|---|---|
| `jpao discover`, `jpao recommend` | Read-only inventory and explained recommendation |
| `jpao init --dry-run`, `jpao init` | Preview, then approved installation. An explicit tier or stack is checked against evidence. |
| `jpao check`, `jpao status`, `jpao doctor` | Run checks, distinguish readiness from installation and explain missing proof |
| `jpao reassess`, `jpao promote`, `jpao upgrade` | Propose a new profile, adopt stronger protections or update the version through a reviewed diff |

The [seven-phase plan](../adr/0005-project-independent-initialization.md#10-plan) keeps the first implementation small. A release PR determines the version under the existing rules. A mandatory manual migration would require a major release. The proposal itself changes no version.
