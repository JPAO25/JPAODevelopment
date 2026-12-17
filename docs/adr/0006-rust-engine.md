# ADR-0006: Evaluate Rust for the portable Playbook engine

**Status:** Proposed
**Date:** 2026-12-17
**Deciders:** the owner. Written with Codex.
**Builds on:** [ADR-0005](0005-project-independent-initialization.md) and [ADR-0001](0001-sdlc-practices-from-five-role-review.md)
**Serves:** [Definition of Success](../definition-of-success.md) and [REQ-006](../requirements/REQ-006-rust-engine.md)
**Amended by:** none yet
**Tracked in:** this pull request

## 1. Context

The portable engine comprises seven Python modules (1,395 lines at 782e3c9). It inventories untrusted directories, recommends protections, plans changes, checks signatures, records recovery data and manages separately authorized host operations. The [terminal proposal](https://github.com/JPAO25/JPAODevelopment/pull/34) embeds a Python archive in Go. One download still requires Python 3.11+ and system tools. The generated project check and CI also depend on Python. Replacing the launcher alone cannot remove those dependencies.

The question is whether a native engine improves installation on clean machines enough to justify shipping platform builds and revalidating the security boundary. No performance or security advantage has been measured.

## 2. Decision

1. Authorize only a time-boxed, read-only Rust experiment after owner acceptance. Keep Python authoritative. Leave Markdown, skills, JSON contracts, stack adapters, generated checks and the Go interface in place. No Rust requirement for adopting repositories.
2. Compare a separate offline executable against a pinned Python reference using identical synthetic trees and inputs. Limit the experiment to discovery, recommendation and inert preview. No approval token, signing key, apply, receipt, host API, telemetry or production dispatch. Mark output experimental and reject mutation flags.
3. Use a versioned JSON process interface with explicit capabilities, bounded inputs, stable exit and error semantics and strict version checks. A future terminal, automation client or local wizard may request a plan. The engine alone enforces minimum tiers and authority. Never execute a binary supplied by the target.
4. Require a follow-up owner decision before shipping any Rust path. A new engine needs a distinct bundle identity and new approvals. Keep previous verified artifacts available for their receipts. Never silently retry a failed operation in another engine.
5. Keep a single production owner for each operation. If approved later, migrate local transactions and their recovery together. Evaluate host operations and replacement of the generated checker separately. Switch clients only after compatibility, independent review and recovery evidence.

## 3. Options considered

| Option | Benefit | Cost or constraint |
|---|---|---|
| Keep Python and improve packaging | Lowest migration cost and strongest continuity | Runtime provisioning or maintaining bundled interpreters |
| Extend Go into the engine | Reuse the terminal toolchain and distribute native builds | Same policy and recovery port, platform-specific file handling still required |
| Trial Rust behind JSON | Explicit types for validated states and controlled access to OS primitives | Cargo dependencies, additional language and platform build matrix |
| Rewrite everything in Rust | Could consolidate native code eventually | Simultaneous UI, policy, trust and recovery changes obscure regressions |

Prefer the reversible trial. If a packaged Python build meets the same distribution goal at lower maintenance cost, keep it. Require a Go comparison before funding a second native toolchain.

## 4. Security (against the baseline)

Keep the [bootstrap trust boundaries](../../BOOTSTRAP.md). Inspect without executing project code. Preserve resource limits, descriptor-relative access and conservative handling of unsupported names. Distinguish a hard refusal from an incomplete inventory. Never follow links. Reject a linked target root. For ordinary nested links, special files or files over 2 MiB, skip reading their contents and report the limit. Preserve sensitive-name redaction. A preview with limits, sensitive findings or conflicts must show the blocker even when the command succeeds. No experimental output can authorize a write. Treat paths and rendered diagnostics as untrusted. Pin the Rust toolchain and lock dependencies. Review build scripts, native dependencies and unsafe blocks. Require independently verifiable provenance for each release target.

Future writes must bind the reviewed bytes, modes, target identity, revision, policy, bundle and receipt to the decision. Recompute before writing. Preserve detached signature namespaces, expiry, role separation, private inputs and replay protection. Keep supplier contact, host mutation and release under separate approvals. Memory safety alone cannot establish any of these properties.

## 5. Privacy

Use generated fixtures only. Keep descriptions and paths local. Publish aggregate timings and redacted differences. Exclude raw trees, receipts, credentials and owner documents from logs and artifacts.

## 6. Reliability

Before any write migration, inject interruptions before and after receipt reservation, each file publication and final audit. Test concurrent edits, unchanged-path rollback, partial writes, resume and rollback refusal after drift. Protect project-owned files. Recover with the original verified engine and a fresh authorized decision. If it is unavailable, stop and escalate to the owner. Disabling Rust only affects new work.

## 7. Accessibility

Preserve noninteractive JSON and plain text, keyboard navigation and explicit text for blocked, recommended and selected states. No color-only status or interactive prompt in automation.

## 8. Measures

Record initial setup steps, prerequisites, compressed size, peak memory and median and p95 elapsed time over 30 runs per fixture on the same machine with cache state recorded. Compare blank, mixed and near-limit trees. Record build effort and dependency review time. A parity failure blocks promotion regardless of speed.

## 9. Consequences

A native build could remove Python from discovery while leaving it necessary in initialized projects. Maintaining Rust, Go and Python together increases patch and release work. Archive the prototype if the owner declines continuation. Projects require no migration for this decision.

## 10. Plan

Proposed budget, one engineer for five working days. Day 1 freezes fixtures and the JSON contract against 782e3c9. Compare only the fields listed in REQ-006, using the reference read-only assessment and an explicit allowlist. Never forward approval IDs or apply instructions. Days 2–3 implement read-only behavior. Day 4 compares Linux and macOS results. Day 5 records costs, alternatives and independent review. Missing platforms or incomplete coverage yield an inconclusive result. Stop at the cap and request a new decision before extending work.

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-006](../requirements/REQ-006-rust-engine.md) | AC-1 | Scope |
| 2 | REQ-006 | AC-2, SEC-1 | Parity and isolation |
| 3 | REQ-006 | AC-3 | Clients |
| 4 | REQ-006 | AC-4, SEC-2 | Decision and trust |
| 5 | REQ-006 | AC-5 | Recovery |

## 12. Reviews

[Independent review and resolutions](../research/2026-12-17-adr-0006-review/README.md). The first review requested changes to discovery semantics and existing-project coverage. The reviewer cleared all three findings on re-review and supports only the five-day read-only trial. Owner decision pending.

## 13. Decisions for the owner

Should we spend five engineer-days on a read-only comparison? Which deployment environments justify native binaries? Who will maintain builds and archived recovery tools? Acceptance funds no production cutover.

## 14. References

[Installer](../../scripts/portable/__main__.py) · [Discovery](../../scripts/portable/check.py) · [Plans](../../scripts/portable/project.py) · [Authority](../../scripts/portable/authority.py) · [Recovery](../../scripts/portable/transaction.py) · [Tests](../../scripts/test_portable.py)

## 15. Amendments

None.

## 16. Implementation notes

Proposal only. No runtime, distribution, workflow or version changes.
