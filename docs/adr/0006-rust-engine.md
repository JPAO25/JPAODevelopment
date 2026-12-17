# ADR-0006: Migrate the Playbook Engine, including Security and Recovery, to Rust

**Status:** Accepted · migration in progress
**Date:** 2026-12-17
**Deciders:** the owner. Written with Codex.
**Builds on:** [ADR-0005](0005-project-independent-initialization.md) and [ADR-0001](0001-sdlc-practices-from-five-role-review.md)
**Serves:** [Definition of Success](../definition-of-success.md) and [REQ-006](../requirements/REQ-006-rust-engine.md)
**Amended by:** owner decision in §15
**Tracked in:** [PR #35](https://github.com/JPAO25/JPAODevelopment/pull/35)

## 1. Context

The [Terminal Installer](../../terminal/README.md) merged in PR #34. It embeds the Python implementation of the Playbook Engine. Running it still requires Python 3.11+. Moving the Playbook Engine to Rust lets us distribute a native executable and keep one implementation of the rules that both interfaces use. The checker generated for adopting projects and their CI can still require Python. No speed or security improvement has been measured.

### Terminology

| Term | Meaning |
|---|---|
| JPAO Playbook | The standards, policies, rules and procedures a project adopts. |
| Standards and Contracts | The existing Markdown guidance, JSON contracts and schemas that define behavior. These remain authoritative. |
| Playbook Engine | The software that interprets and applies the JPAO Playbook. Both interfaces use this implementation. |
| Security and Recovery | Components of the Playbook Engine responsible for authorization, integrity, safe changes, audit, resume and rollback. |
| CLI | The developer-facing command-line interface. The Terminal Installer is its interactive Go interface built with Bubble Tea and Lip Gloss. |
| AI Agent | The AI-driven interface. It invokes the Playbook Engine through noninteractive commands and structured output. |

## 2. Decision

1. Migrate the Playbook Engine from Python to Rust. Retain the Go Terminal Installer for now. Support the CLI and AI Agent. Exclude a graphical installer (GUI) from development, distribution and support.
2. Keep Standards and Contracts, existing tier names and IDs, risk floors, stack adapters, project-owned files and generated checks. Preserve automation commands, documented JSON and exit behavior. Do not require Rust tooling in adopting projects.
3. Route both interfaces through one verified Playbook Engine executable using a versioned JSON process boundary. Validate capabilities and input limits, reject unsupported versions and never resolve an executable from the target. Neither interface may lower protections or grant approval. Give the AI Agent only preview access on an isolated account without private receipts, signing agents, owner keys, administrative credentials or access to the trusted runner. An owner independently reviews the exact files, modes, target and plan ID with the trusted CLI before the runner applies a signed decision, including Terminal Installer requests.
4. Migrate Security and Recovery to Rust with the operations they protect. Cover local installation, promotion, upgrades, host operations and their corresponding recovery paths. Retain distinct approvals for local, supplier, host and release actions. Give the Rust implementation a distinct bundle identity. Require fresh signatures for its plans.
5. Move production operations in stages after the evidence in §10 passes. Keep one active writer per operation. Preserve verified Python artifacts for earlier receipts. Never retry a failed write through another implementation.

## 3. Options considered

| Option | Benefit | Cost or constraint |
|---|---|---|
| Keep Python and improve packaging | Lowest migration cost and strongest continuity | Runtime provisioning or maintaining bundled interpreters |
| Extend Go into the engine | Reuse the terminal toolchain and distribute native builds | Same policy and recovery port, platform-specific file handling still required |
| Migrate to Rust behind JSON | Explicit types for validated states and controlled access to OS primitives | Cargo dependencies, additional language and platform build matrix |
| Rewrite everything in Rust | Could consolidate native code eventually | Simultaneous UI, policy, trust and recovery changes obscure regressions |

The owner chose a staged Rust migration to preserve the existing interfaces and isolate changes to sensitive operations. Packaging Python leaves interpreter maintenance in place. Extending Go would simplify the toolchain, but would still require porting and validating the same authorization and recovery logic.

## 4. Security (against the baseline)

Keep the [bootstrap trust boundaries](../../BOOTSTRAP.md). Inspect without executing project code. Preserve resource limits, descriptor-relative access and conservative handling of unsupported names. Distinguish a hard refusal from an incomplete inventory. Never follow links. Reject a linked target root. For ordinary nested links, special files or files over 2 MiB, skip reading their contents and report the limit. Preserve sensitive-name redaction. A preview with limits, sensitive findings or conflicts must show the blocker even when the command succeeds. A preview alone never authorizes a write. Treat paths and rendered diagnostics as untrusted. Pin the Rust toolchain and lock dependencies. Review build scripts, native dependencies and unsafe blocks. Require independently verifiable provenance for each release target.

Writes must bind the reviewed bytes, modes, target identity, revision, policy, bundle and receipt to the decision. Recompute before writing. Preserve detached signature namespaces, expiry, role separation, private inputs and replay protection. Keep supplier contact, host mutation and release under separate approvals. Preserve the read-only host-rollback command. Reject approval flags for that command. Only the owner may remove the unchanged added ruleset in GitHub after comparing the prior state. Verify remaining rules before local CI rollback. Memory safety alone cannot establish any of these properties.

## 5. Privacy

Use generated fixtures for comparisons and disposable, explicitly authorized targets for live host tests. Keep descriptions and paths local. Publish aggregate timings and redacted differences. Exclude raw trees, receipts, credentials and owner documents from logs and artifacts.

## 6. Reliability

Reserve a private receipt exclusively before the first write. Retain the receipt, audit and every recovery generation marker together. A missing final audit requires inspection of actual state. Never infer success or retry automatically. Reject concurrent consumption of a generation and stop at the generation limit.

Local rollback affecting a workflow or a hosted checker must preserve the existing requiresClearance calculation. In addition to normal rollback authorization, verify separate owner clearance in the jpao-retire namespace for this exact plan, with a nonblank reference, requirements marked removed or never-enforced, and an integer issue time no more than 900 seconds old (reject future times and age ≥900 seconds).

Before any write migration, inject interruptions before and after receipt reservation, each file publication and final audit. Test concurrent edits, unchanged-path rollback, partial writes, resume and rollback refusal after drift. Protect project-owned files. Recover with the original verified Playbook Engine and a fresh authorized decision. If it is unavailable, stop and escalate to the owner. Disabling Rust only affects new work.

## 7. Accessibility

Preserve noninteractive JSON and plain text, keyboard navigation and explicit text for blocked, recommended and selected states. No color-only status or interactive prompt in automation.

## 8. Measures

Record initial setup steps, prerequisites, compressed size, peak memory and median and p95 elapsed time over 30 runs per fixture on the same machine with cache state recorded. Compare blank, mixed and near-limit trees. Record build effort and dependency review time. Behavioral differences block cutover until resolved. Timing results inform optimization and cannot waive security requirements.

## 9. Consequences

The Go Terminal Installer must replace its Python archive invocation with a verified Rust executable at cutover. The AI Agent keeps the existing automation commands. Release maintainers must build, attest and patch binaries for supported platforms and retain older recovery artifacts. Python remains in the generated project checker and in previous recovery tools. This ADR makes no immediate change to an adopting repository.

## 10. Plan

| Stage | Work | Exit evidence |
|---|---|---|
| 1. Freeze behavior | Pin the Python reference, record fixtures and capture both interfaces’ current behavior. Use 782e3c9 for the original comparison and rerun against the current release before cutover. | Reviewed fixtures, field list and baseline measurements |
| 2. Port read-only operations | Implement discovery, recommendations, inert plans, checks, status and diagnostics. Disable writes and network in this stage. | AC-1 to AC-3 and SEC-1 pass on Linux and macOS |
| 3. Port local Security and Recovery | Implement verification, policy enforcement, signed local transactions, receipts, resume and rollback together. Exercise only isolated fixtures until verified. | SEC-2 and AC-5 pass, including prior-receipt recovery |
| 4. Port host operations | Verify supplier authorization, host planning, scoped mutation, read-back and owner-only host rollback inspection on disposable targets. | SEC-3 passes with redacted evidence |
| 5. Switch interfaces | Package verified binaries, test the retained Terminal Installer and AI Agent against the same builds, and rehearse rollback. | AC-4 and AC-6 pass, independent security review and owner release approval recorded |

A failed gate keeps that operation on the previous verified implementation for new work. Never transfer an in-flight transaction. Remove Python from active dispatch only after all supported commands pass. Preserve the recovery path in §6.

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-006](../requirements/REQ-006-rust-engine.md) | AC-1, AC-6 | Scope |
| 2 | REQ-006 | AC-2, SEC-1 | Parity and isolation |
| 3 | REQ-006 | AC-3 | Clients |
| 4 | REQ-006 | SEC-2, SEC-3 | Security and Recovery |
| 5 | REQ-006 | AC-4, AC-5, AC-6 | Cutover and recovery |

## 12. Reviews

The [original independent review](../research/2026-12-17-adr-0006-review/README.md) cleared three findings for a read-only trial. It did not assess this expanded migration. See the [expanded security review](../research/2026-12-17-adr-0006-review/security.md). Independent implementation review remains mandatory before production cutover.

## 13. Owner decisions

The owner approved the Rust migration for the Playbook Engine and its Security and Recovery components, retained the Go Terminal Installer for now, excluded the GUI and kept Standards and Contracts. The rollout sequence in §10 implements these decisions. Normal signed approvals remain mandatory.

## 14. References

[Installer](../../scripts/portable/__main__.py) · [Discovery](../../scripts/portable/check.py) · [Plans](../../scripts/portable/project.py) · [Authority](../../scripts/portable/authority.py) · [Recovery](../../scripts/portable/transaction.py) · [Tests](../../scripts/test_portable.py)

## 15. Amendments

| Date | Decision | Effect |
|---|---|---|
| 2026-12-17 | Owner approved migration after the original feasibility proposal | Replaces the five-day trial limit. Read-only comparison becomes the first implementation gate. |

## 16. Implementation notes

This record authorizes migration work. The Python Playbook Engine remains in use until the rollout gates pass. PR #35 changed documentation only. The [Rust discovery, planning and diagnostics component](../../engine/README.md) runs separately from both production interfaces.
