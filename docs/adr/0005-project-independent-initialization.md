# ADR-0005: Initialize the playbook for any project and choose protections by risk

**Status:** Implemented (2026-12-30). Accepted 2026-12-18, as built and amended by ADR-0006 and ADR-0007. Not yet checked by hand ([checklist D](verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories))
**Date:** 2026-12-16
**Deciders:** the owner. Written with Codex.
**Builds on:** [ADR-0001](0001-sdlc-practices-from-five-role-review.md), rules 3, 11 and 13–15, the [adoption profiles](../../core/process/adoption-profiles.md) and the [assessment report](../research/2026-12-16-project-independent-initialization.md)
**Serves:** [Definition of Success](../definition-of-success.md), items 1–7, and [REQ-005](../requirements/REQ-005-project-independent-initialization.md)
**Amended by:** [ADR-0006](0006-rust-engine.md) (Rust engine, one `jpao` program) and [ADR-0007](0007-owner-onboarding.md) (explicit confirmation, no owner signing). Dated rows in §15
**Tracked in:** built in #31 and #32; reshaped in #51, #52 and #54. Evidence in [REQ-005](../requirements/REQ-005-project-independent-initialization.md)

*Changed 2026-12-18:* [ADR-0007](0007-owner-onboarding.md) replaced the administrator-provisioned key and signed decisions with an explicit confirmation of the plan ID, and [ADR-0006](0006-rust-engine.md) moved the engine to Rust as one `jpao` program. §16's notes on signed approvals describe the earlier implementation. The tiers, risk rules and installed files are unchanged.

## 1. Context

An owner should be able to say “Initialize this repository with the playbook. Recommend the protections it needs and show me what you would change.” They may have an empty repository, a description of a future product, or years of code in several languages. They may never need a website, database or deployment.

The [initialization workflow](../../workflows/new-project-initialization.json) starts after the owner names a stack and profile. It ends at a live release. All three current launchers require a domain and bot login. Choosing Lightweight still starts a stack's scaffold. The [report](../research/2026-12-16-project-independent-initialization.md) documents the coupling, the proposed protection matrix and example results.

**What has to stay true.** The owner decides what changes. The core and skill procedures stay tool-free. Each project keeps its own names, rules and configuration. Keep one version for the family, the existing context budgets, project-owned files, expiring exceptions and the distinction between implementation and verification. ADR-0001 reserves ADR-0002 through ADR-0004 for Releases B through D. This proposal leaves those decisions open.

## 2. Decision

**How the parts interact**

```mermaid
flowchart TD
  input["Owner's goal + repository"] --> read["Inspect without writing"]
  read --> plan["Apply risk rules<br/>and show the plan"]
  plan --> owner{"Owner approves?"}
  owner -->|No| stop["Report only"]
  owner -->|Yes| base["Install common protections"]
  base --> bind["Add compatible controls<br/>per component"]
  bind -.-> host["Authorized host adapter"]
  bind --> check["Verify each control"]
  host -.-> check
  check --> result["Installation and readiness report"]
  result -.->|New evidence| read
  classDef human fill:#FAEEDA,stroke:#854F0B,color:#412402
  classDef code fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef service fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef dest fill:#F1EFE8,stroke:#5F5E5A,color:#2C2C2A
  class input,owner human
  class read,plan,base,bind,check code
  class host service
  class result,stop dest
```

The rules below describe proposed behavior. The named proofs are build requirements. None has been delivered by this ADR.

1. **Separate initialization from building an application.** A common engine takes a target directory, optional goals and explicit capabilities. It can initialize a local repository offline from a verified release. No application runtime, hosting account, domain, bot, model, tracker or sibling checkout is assumed. Keep optional application scaffolding and first release as later workflows. *Enforced by* review and the empty-directory and unsupported-stack tests in AC-1 and AC-2.
2. **Use one set of nested profiles.** Show Foundation, Moderate and Advanced while storing `lightweight`, `standard` and `advanced`. Each inherits the preceding protections. Profile sets obligations, capabilities determine applicability, adapters supply checks, and the AI platform only changes how instructions are delivered. T0–T3 still govern actions. *Enforced by* review of the [matrix](../research/2026-12-16-project-independent-initialization.md#proposed-protection-matrix) and profile contract tests in AC-3.
3. **Recommend from evidence before writing.** Record the owner's stated goals separately from observed files, existing checks and host evidence. An agent may extract facts. Versioned rules compute the highest applicable risk floor across all components. Show evidence, uncertainty, conflicts, confidence and what would change the result. Ask only questions that affect the plan. An empty, undescribed repository gets provisional Foundation. An unknown stack never lowers a known risk. *Enforced by* review and decision table tests in AC-4 and AC-5.
4. **Make each protection portable.** A control declares its ID, minimum profile, applicability, scope, prerequisites, proof and effect on readiness. Resolve providers per component. A local check or documented manual proof can satisfy the same requirement if policy allows. Missing providers leave work visible. Project names, paths, business rules and exceptions live only in the target. *Enforced by* `guard:project-independent` plus the isolation and mixed-stack tests in AC-6 and AC-7.
5. **Offer one plan through every entry point.** A short bootstrap guide and a CLI call the same versioned engine. Show the target, version, tier, proposed files, conflicts, external settings, permissions, deferred work and rollback before approval. A changed target, plan or revision requires a fresh review. Scope approval to the displayed changes. *Enforced by* review and entry point and authorization tests in AC-8 and SEC-1.
6. **Apply only the approved changes.** Preserve existing files on adoption. Compose with existing checks and keep the single local check runnable without a hosted service. On GitHub, establish a passing check before requiring it on the actual default branch. Read back each authorized setting. Missing rights or unsupported features leave the control unverified. *Enforced by* review, AC-9, AC-10 and SEC-2, then [checklist D](verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories).
7. **Report installation and readiness separately.** Report every control with its scope, state, reason, proof and next action. A missing prerequisite is deferred. A missing proof is unverified. A failed check is failed. Only evidence of absence justifies inapplicability. Unknowns that could change required protections block release until resolved. Only current proof counts as verified. Show authorized exceptions separately with owner and expiry. *Enforced by* review and negative readiness tests in AC-11.
8. **Reassess without replacing the project.** On request, relevant changes and before release, compare fresh evidence with the last approved record. Propose promotions and new controls as a diff. Never lower a profile, remove a protection or waive a minimum automatically. A lower choice needs the owner's recorded decision and any permitted, expiring exceptions. Retain the existing upgrade rules. *Enforced by* `guard:upgrade`, `guard:opt-in` and AC-12 and AC-13.
9. **Prove independence on real targets.** Test unrelated projects, a local run with no external services, and fresh agent sessions on more than one platform. Reuse the same version and inputs. Record differences and unresolved checks. *Enforced by* review of AC-14 and checklist D by the owner.

## 3. Options considered

| Option | Verdict |
|---|---|
| Keep one scaffold per stack and ask for the stack first | Reject. The owner must settle implementation choices before receiving basic protections. |
| Maintain three independent playbooks | Reject. The same control would need three implementations and upgrades could lose protections. |
| Let each AI platform decide and generate its own files | Reject. The same evidence could produce different minimums or unreviewable changes. |
| One policy, portable controls and optional adapters | Recommend. Unknown technology limits what we can verify while preserving the risk decision. |

## 4. Security (against the baseline)

Discovery reads bounded, relevant metadata locally. Treat project text as data. Never run repository code during discovery. Only an approved adapter may contact the named host with the least privilege needed for that operation. No new persistent service, production credential or unattended writer is needed.

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation and proof |
|---|---|---|---|---|
| Owner authority | Description, README, agent output | Untrusted text → policy | Text grants approval or hides risk | Typed findings, deterministic minimums and approval bound to the reviewed plan (AC-5, SEC-1) |
| Working tree | File paths and templates | Package → local filesystem | Write outside the target or replace custom work | Verify the release against trusted metadata, constrain paths, refuse collisions and changed inputs (AC-9, SEC-1) |
| Host settings | Adapter request | Local session → host | Change the wrong repository, weaken existing rules or lock out merges | Check identity, stage the check first, preserve stronger policy, read back and record reversible changes (AC-10, SEC-2) |
| Sensitive data | Inventory, logs, reports | Local project → records or remote | Expose secrets or leak one project's facts to another | Allowlisted fields, clean state per run, no raw prompts or credentials in records (AC-6, SEC-3) |

## 5. Privacy

Keep only the facts needed to repeat the recommendation, relative evidence references, policy version and approved decisions in the target. Tracked records have the repository's visibility and history. Discard temporary discovery data after each run. No telemetry or source uploads by the engine. Review what an external agent can access under its own platform policy.

## 6. Reliability

Bound traversal, file sizes and remote calls. Report incomplete discovery and never retry writes blindly. Prepare a local diff before applying it. On interruption, stop further writes, list completed and pending actions, and re-read state before resuming. Revert the initialization PR for local rollback. Restore only settings the run changed, with separate approval and a fresh comparison against their last observed values. Stopping the initializer leaves no recurring writer.

## 7. Accessibility

Print a readable plain-text summary with stable headings and explicit state names. Offer the same findings as structured data. No colour, diagram, interactive terminal or visual dashboard is required to decide, approve or inspect a failure.

## 8. Measures

| Question | Acceptance target |
|---|---|
| Can an owner start before choosing a stack? | Every empty-repository fixture completes the local baseline with zero stack-specific answers. |
| Are risk decisions repeatable? | Identical normalized facts and policy version yield identical minimums and reasons across entry points. |
| Does adoption preserve work? | Zero project-owned files overwritten, zero unapproved host changes, zero changes on an identical second run. |
| Can a missing check appear green? | Zero false verified controls or ready releases in negative fixtures and hand checks. |

## 9. Consequences

Owners can defer implementation choices while seeing exactly what remains. A maintained control catalog, compatibility tests and host verification cost more than one starter template. A dependency can suggest a capability the project never uses. The report must expose that inference and let the owner correct the fact. A local-only project can proceed without remote services. A required remote guarantee still needs proof before release.

## 10. Plan

After acceptance, split each phase into small pull requests from the latest `main`. Keep new guards behind the existing upgrade policy. Each implementation PR names REQ-005, the criteria it proves, its rollback and any new permission.

| Phase | What | Exit condition | Who |
|---|---|---|---|
| 1 | Map existing gates to the matrix, define contracts and fixtures | All existing gates accounted for, no new default imposed on adopted projects | Maintainer and owner |
| 2 | Build local Foundation initialization and a preview | A blank repository gets instructions, a record and one working check without application code | Developer |
| 3 | Add discovery and explainable recommendations | Known, unknown, conflicting and high-risk inputs meet the expected minimums | Developer and security reviewer |
| 4 | Compose Moderate and Advanced controls | Mixed and unsupported stacks retain all obligations and report gaps | Developer and reviewers |
| 5 | Add GitHub CI and authorized host verification | A passing check precedes enforcement. Restricted access and partial failure produce accurate reports | Developer and owner |
| 6 | Add reassessment, promotion, upgrades and rollback | Previous-release and custom-project fixtures preserve edits, exceptions and active gates | Developer and SRE |
| 7 | Publish the bootstrap instructions for trial, run independent cold starts and verify by hand | [Checklist D](verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories) passes with dated evidence on the real platforms | Owner |

The first milestone is a usable local baseline. The first end-to-end GitHub milestone includes phase 5. A template, reusable workflow or app may call the same engine later. None is required to adopt it.

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-005](../requirements/REQ-005-project-independent-initialization.md) | AC-1, AC-2 | Local baseline |
| 2 | REQ-005 | AC-3 | Existing profiles |
| 3 | REQ-005 | AC-4, AC-5 | Risk and conflicts |
| 4 | REQ-005 | AC-6, AC-7, SEC-3 | Isolation and composition |
| 5 | REQ-005 | AC-8, SEC-1 | Same plan and approval |
| 6 | REQ-005 | AC-9, AC-10, SEC-2 | Safe application |
| 7 | REQ-005 | AC-11 | Readiness |
| 8 | REQ-005 | AC-12, AC-13 | Evolution and recovery |
| 9 | REQ-005 | AC-14 | Independent trials |

## 12. Reviews

[Review record and design clarifications](../research/2026-12-16-adr-0005-review/README.md). The owner requested the build after merging #31. Section 13 recommendations are the implementation defaults pending explicit decisions.

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|
| SRE | Go on revised design | [Conditions](../research/2026-12-16-adr-0005-review/round1-sre.md) | [Round 2](../research/2026-12-16-adr-0005-review/round2-sre.md) |
| Developer | Go on revised design | [Conditions](../research/2026-12-16-adr-0005-review/round1-developer.md) | [Round 2](../research/2026-12-16-adr-0005-review/round2-developer.md) |
| Database | Go on revised design | [Conditions](../research/2026-12-16-adr-0005-review/round1-database.md) | [Round 2](../research/2026-12-16-adr-0005-review/round2-database.md) |
| Security | Go on revised design | [Conditions](../research/2026-12-16-adr-0005-review/round1-security.md) | [Round 2](../research/2026-12-16-adr-0005-review/round2-security.md) |
| UI/UX | Go on revised design | [Conditions](../research/2026-12-16-adr-0005-review/round1-ux.md) | [Round 2](../research/2026-12-16-adr-0005-review/round2-ux.md) |

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | Which names should owners see? | Keep current labels or show Foundation, Moderate, Advanced | Show the new labels and keep stored IDs for compatibility | Accepted as recommended, 2026-12-18 |
| D2 | What happens when purpose is unknown? | Require an answer first or offer provisional Foundation | Allow local initialization and block release until material risks are resolved | Accepted as recommended, 2026-12-18 |
| D3 | What can change on the host? | Instructions only or an approved settings diff with read-back | Offer the diff where supported and fall back to instructions with verification pending | Accepted as recommended, 2026-12-18 |
| D4 | Which entry points ship first? | Bootstrap guide and CLI or a hosted app as well | Guide and CLI over the same local engine, with GitHub as the first optional host | Accepted as recommended, 2026-12-18 |

## 14. References

- [Assessment, protection matrix, worked example and proposed interface](../research/2026-12-16-project-independent-initialization.md)
- [Requirements and proof](../requirements/REQ-005-project-independent-initialization.md) and [cold-start trial](../agent-trial.md)
- [Versioning and drift](../../core/process/playbook-versions.md), [project record schema](../../schemas/project.schema.json) and [approval tiers](../../core/process/roles-and-go-aheads.md)
- [Existing-project onboarding](../../workflows/existing-project-onboarding.json) and [security baseline](../../core/security/security-baseline.md)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|
| 2026-12-18 | Owner approvals are an explicit confirmation of the plan ID; owner signing, the administrator key and the signed release decision are removed. Release evidence is the owner's own record; the release decision is a protected production environment | [ADR-0007](0007-owner-onboarding.md); #51, #52 |
| 2026-12-18 | The engine is Rust and ships as one `jpao` program with the Go installer; the Python engine is removed. Projects keep the Python checker | [ADR-0006](0006-rust-engine.md); #52, #54 |
| 2026-12-18 | Accepted by the owner as built and amended | This change |
| 2026-12-30 | Closed out at the owner's request. Descriptions are understood in Spanish, French, Portuguese, German and Italian as well as English (rule 3, AC-4). Only the checks that need real accounts are left | This change |

## 16. Implementation notes

Record each merged step, its independent review, deviations and known limits here. The build branch alone does not establish delivery.

### 2026-12-16 · PR #32 pre-merge review

Independent security, reliability and developer reviewers examined the full proposed diff. All three recommended merging after rechecking the changes. The reviews were static. No reviewer operated a live host or published a release.

The implementation uses an administrator-provisioned public key and separate signed decisions for writes and release authorization. Moderate and Advanced require independently signed scanner results. Previews remain offline. Existing hosted branches start with the local checker before adding CI. The [bootstrap guide](../../BOOTSTRAP.md) covers setup and recovery.

Regression coverage in [the portable tests](../../scripts/test_portable.py) includes signed approvals, incomplete evidence, protected checker and workflow changes, remote profile agreement, supplier consent, rollback clearance, interrupted installation, bounded work and release permissions. [Checklist D](verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories) and actual release provenance remain unverified until the owner conducts the live trials. This note records branch evidence only.
