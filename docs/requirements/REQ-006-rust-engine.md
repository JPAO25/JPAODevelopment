# REQ-006: Migrate the Playbook Engine and its Security and Recovery components to Rust

**Status:** Open
**Owner:** the owner. **Priority:** Must. **Release:** Unscheduled.
**From:** [ADR-0006](../adr/0006-rust-engine.md), rules 1–5.
**Depends on:** accepted ADR-0006 and the staged verification plan in §10.

## Why

Give the CLI and AI Agent one Rust Playbook Engine while preserving [REQ-005](REQ-005-project-independent-initialization.md).

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | Run the Rust Playbook Engine for offline discovery and planning on Linux and macOS without Python, Go, Cargo or network at runtime. Keep Standards and Contracts, existing profiles and project-owned files unchanged. | Clean-machine logs and diff | Pending |
| AC-2 | Compare blank, unknown, multilingual, conflicting, sensitive, over-limit and all tier fixtures. Include an existing higher profile, requested downgrade, edited seed and divergent sync file. Match the field list below exactly or stop and report the difference. | Versioned differential suite and reviewed exceptions | Pending |
| SEC-1 | During read-only testing deny writes and network, monitor file access and process creation. Refuse target-root links, depth and total byte breaches, escaping paths and mutation flags. For ordinary nested links, special files and individual files over 2 MiB, skip content access and require an incomplete preview with limits. Distinguish hard error, incomplete preview and clean preview in fixtures. Limits, sensitive findings or conflicts must block installation. All previews are inert. Verify no target execution or sensitive log output. | Sandbox trace and negative tests | Pending |
| AC-3 | Reject unsupported versions, ambiguous fields and invalid input. Test stable machine errors and exit codes plus plain output in noninteractive sessions. | Contract fixtures | Pending |
| AC-4 | Publish §8 measurements, platform coverage, dependency review, build provenance and rollback results. Require independent security design and implementation review and owner release approval before cutover. | Decision record | Pending |
| SEC-2 | Before production writes prove changed plans, cross-engine approvals, replay, expired or wrong-role signatures and unsafe receipt paths fail closed. Verify artifact identity and provenance. | Security tests and independent review | Pending |
| AC-5 | Before changing transaction ownership, pass interruption, concurrent edit, rollback and resume tests including prior receipts with their original Playbook Engine. Reserve receipts exclusively before writes, retain .used-* markers, reject concurrent replay, stop at generation exhaustion and inspect missing final audits. No fallback writes. | Recovery drill on each supported platform | Pending |
| SEC-3 | On disposable targets, reject unauthorized supplier contact, changed host scope, stale evidence and cross-role signatures. Verify scoped host changes, partial failure reporting, read-back before retry and read-only host rollback. Reject --approve for host-rollback, assert zero mutations and record owner-only removal and verification in GitHub. Keep release blocked without its own evidence and approval. | Negative fixtures and authorized host drill | Pending |
| AC-6 | Test the retained Go Terminal Installer and AI Agent against the same verified Rust build. Equivalent inputs must produce identical minimums, selected tiers, plan IDs and blockers. Test all existing commands, JSON consumers and noninteractive exit codes. Prove the isolated AI Agent cannot access private credentials, receipts or write operations. Test signed apply and recovery separately on a trusted runner after independent owner review of full file contents, permissions and plan ID. Ship no GUI. | End-to-end interface and command matrix on Linux and macOS | Pending |

## Security and Recovery drills

AC-5 and SEC-2 require a separate jpao-retire signature whenever rollback touches a workflow or hosted checker covered by requiresClearance. With otherwise valid approval, reject absent or mismatched clearance, the wrong namespace, invalid requirement status, blank evidence reference, future issue time or age of 900 seconds or more. Verify refusal before consuming the generation or changing files. Test both permitted requirement statuses and the non-hosted case.

## Comparison contract

Run the pinned Python `recommend --json` command on the same fixture with identical inputs. Compare only `components`, `declared`, `current`, `recommended`, `selected`, `confidence`, `reasons`, `questions`, `limits`, `sensitive`, `kept`, `conflicts`, `obligations`, `deferred`, `ci`, `policy`, `version` and `changes` (paths, before and after digests and modes). Compare error category and exit status separately. Reject unknown output fields in the isolated read-only comparison schema. Exclude reference-only metadata including approval IDs and next-step instructions. The allowlist applies only to this comparison. Production compatibility tests must also cover approval IDs, plan binding, receipts, errors and recovery instructions. A successful assessment never means permission to install.

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0006](../adr/0006-rust-engine.md), rules 1–5 |
| Decision | [ADR-0007](../adr/0007-owner-onboarding.md), rules 1–4 |
| Tests | [Existing reference suite](../../scripts/test_portable.py). [Isolated assessment tests](../../engine/tests/parity.py). Production evidence pending. |
