# REQ-006: Assess a native portable engine without changing installed projects

**Status:** Open
**Owner:** the owner. **Priority:** Should. **Release:** Unscheduled.
**From:** [ADR-0006](../adr/0006-rust-engine.md), rules 1–5.
**Depends on:** owner approval before starting the experiment.

## Why

Decide whether removing interpreter setup for discovery justifies another toolchain while preserving [REQ-005](REQ-005-project-independent-initialization.md).

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | Run a standalone prototype on Linux and macOS without Python, Go, Cargo or network at runtime. Existing projects and production entry points stay unchanged. | Clean-machine logs and diff | Pending |
| AC-2 | Compare blank, unknown, multilingual, conflicting, sensitive, over-limit and all tier fixtures. Include an existing higher profile, requested downgrade, edited seed and divergent sync file. Match the field list below exactly or stop and report the difference. | Versioned differential suite and reviewed exceptions | Pending |
| SEC-1 | Deny writes and network, monitor file access and process creation. Refuse target-root links, depth and total byte breaches, escaping paths and mutation flags. For ordinary nested links, special files and individual files over 2 MiB, skip content access and require an incomplete preview with limits. Distinguish hard error, incomplete preview and clean preview in fixtures. Limits, sensitive findings or conflicts must block installation. All previews are inert. Verify no target execution or sensitive log output. | Sandbox trace and negative tests | Pending |
| AC-3 | Reject unsupported versions, ambiguous fields and invalid input. Test stable machine errors and exit codes plus plain output in noninteractive sessions. | Contract fixtures | Pending |
| AC-4 | Publish the measurements from §8, platform coverage, costs and packaging and Go comparison. Require independent review and a new owner decision before production use. | Decision record | Pending |
| SEC-2 | Before production writes prove changed plans, cross-engine approvals, replay, expired or wrong-role signatures and unsafe receipt paths fail closed. Verify artifact identity and provenance. | Security tests and independent review | Future gate |
| AC-5 | Before changing transaction ownership, pass interruption, concurrent edit, rollback and resume tests including prior receipts with their original engine. No fallback writes. | Recovery drill on each supported platform | Future gate |

## Comparison contract

Run the pinned Python `recommend --json` command on the same fixture with identical inputs. Compare only `components`, `declared`, `current`, `recommended`, `selected`, `confidence`, `reasons`, `questions`, `limits`, `sensitive`, `kept`, `conflicts`, `obligations`, `deferred`, `ci`, `policy`, `version` and `changes` (paths, before and after digests and modes). Compare error category and exit status separately. Reject unknown output fields in the experimental schema. Exclude reference-only metadata including approval IDs and next-step instructions. A successful assessment never means permission to install.

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0006](../adr/0006-rust-engine.md), rules 1–5 |
| Tests | [Existing reference suite](../../scripts/test_portable.py). No Rust implementation yet. |
