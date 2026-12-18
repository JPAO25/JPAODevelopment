# REQ-006: Move the Playbook Engine to Rust

**Status:** Partial (AC-1 and AC-4 complete at the first attested release)
**Owner:** the owner. **Priority:** Must. **Release:** Unscheduled.
**From:** [ADR-0006](../adr/0006-rust-engine.md) and [ADR-0007](../adr/0007-owner-onboarding.md).

## Why

Users install the playbook with one downloaded program, without Python, while every protection of the Python engine is kept.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | The Rust `jpao` runs every command on Linux and macOS with no Python, Go or Cargo at run time, and contacts the network only for `host` and `host-rollback`. | Each native release build runs the full suite and the reference on its own runner (Linux x86-64 and ARM, macOS ARM); the macOS Intel build is cross-compiled | Release workflow; proven at the next release |
| AC-2 | Same results as the Python engine on blank, unknown, mixed, multilingual, sensitive, linked, over-limit, deployment, Git-revision, worktree and malformed-register projects, for discover, recommend, init, reassess, check, status and upgrade, and after real installs on twin projects: identical files, modes and receipt contents. Only the engine identity and IDs derived from it differ. | `engine/tests/parity.py` (PR #52), then the 140 recorded results in `engine/tests/reference.json` checked by `engine/tests/reference.py` | Passes locally on Linux; CI on Linux and macOS |
| AC-3 | The same commands, flags, JSON fields, refusals and exit codes as the Python engine. | `scripts/test_portable.py` (`Portable`, `AutomaticReceipt`) run against the Rust binary | Passes locally; CI on Linux and macOS |
| SEC-1 | Previews change nothing. Links, special and oversized files, depth, entry, byte and time limits and possible secrets are reported or refused, and block installation. No project code runs. | `test_secret_and_symlink`, `test_secret_redaction`, `test_revision_and_modes`, `test_unsupported_and_occupied`, `test_offline` against Rust | Passes locally |
| SEC-2 | A changed plan, a wrong or stale ID, conflicts and receipt paths inside the target or in a shared folder are refused before any write. | `test_stale_plan`, `test_private_inputs_and_lock`, `test_shared_receipt_folder_refused`, `test_unsupported_and_occupied` against Rust | Passes locally |
| AC-5 | Interrupted installs resume; rollback restores files and modes; each recovery plan works once; receipts are reserved before writing; either engine can undo the other's install. | `test_recovery`, `test_recovery_approval_consumed`, `test_preserve_permissions_and_audit`, `test_resume_requires_safe_inputs_and_final_validation` against Rust; cross-engine rollback in `parity.py` (PR #52) | Passes locally |
| SEC-3 | GitHub protections: refused without a successful baseline run, a matching record or a reviewed workflow; additive only; read back before reporting success; an interrupted write is recognised on the next read; `host-rollback` is read-only. | Rust `host::tests` with a fake GitHub | Passes locally |
| AC-4 | Releases build the engine for Linux and macOS (x86-64 and ARM) and attest each binary. | `binaries` job in the release workflow; attestation of `dist/jpao-*`; `test_provenance_precedes_publication` | Workflow in place; first attested release pending |
| AC-6 | The Go Terminal Installer runs the Rust binary and its tests pass on Linux and macOS. The Python engine is removed. | CI `terminal` job: Go tests, then the reference and the whole suite through the built `jpao`; `scripts/portable/` deleted | Passes locally on Linux; CI on Linux and macOS |

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0006](../adr/0006-rust-engine.md), [ADR-0007](../adr/0007-owner-onboarding.md) |
| Tests | [Recorded reference](../../engine/tests/reference.py), [command-line suite](../../scripts/test_portable.py), Rust unit tests in `engine/src`, [installer tests](../../terminal/main_test.go) |
