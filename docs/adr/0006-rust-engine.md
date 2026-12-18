# ADR-0006: Move the Playbook Engine to Rust

**Status:** Accepted · revised 2026-12-18 (§15) · Implemented; verified by hand after the first `jpao` release ([checklist E](verify-by-hand.md#e-adr-0006-and-adr-0007-download-jpao-install-protect-and-undo))
**Date:** 2026-12-17
**Deciders:** the owner. Written with Codex; revised with Claude.
**Builds on:** [ADR-0005](0005-project-independent-initialization.md), [ADR-0007](0007-owner-onboarding.md) and [ADR-0001](0001-sdlc-practices-from-five-role-review.md)
**Serves:** [Definition of Success](../definition-of-success.md) and [REQ-006](../requirements/REQ-006-rust-engine.md)

## 1. Context

The [Terminal Installer](../../terminal/README.md) embeds the Python Playbook Engine, so installing the playbook needs Python 3.11+ on the user's computer. A native engine lets users download one file and run it. The first version of this decision planned a staged port that carried the owner-signing model into Rust: signed approvals, a signed GitHub drill and separate trust code. ADR-0007 dropped owner signing, which removes most of that work.

### Terminology

| Term | Meaning |
|---|---|
| Playbook Engine | The `jpao` program: discovery, recommendations, plans, installs, recovery, status and GitHub protections |
| Terminal Installer | The interactive Go interface. It shows the engine's plan and asks the engine to apply it |
| Project checker | `.playbook/check.py`, copied into each project and run by its CI. It stays Python |

## 2. Decision

1. **One engine, in Rust.** Port the Python engine command for command: the same flags, JSON fields, exit codes, plan binding and receipt format. Then remove the Python engine. Don't run two engines side by side.
2. **Keep the Go Terminal Installer.** It calls the engine and never decides anything itself.
3. **No signing code** (ADR-0007). Approval is `--approve PLAN_ID`; GitHub changes use the user's GitHub sign-in.
4. **Linux and macOS first; Windows later**, as a separate decision. The engine relies on Unix directory handles, file locks and exclusive renames.
5. **Projects keep their Python checker.** Generated projects and their CI still run `python3 -I .playbook/check.py`. Converting it is a separate decision.
6. **Ship signed binaries.** The release workflow builds the engine for each supported platform and attests each binary, as it does the skills today.

## 3. Options considered

| Option | Benefit | Cost or constraint |
|---|---|---|
| Port to Rust behind the same command line | One native binary; typed handling of file system edge cases | A second language in the repository |
| Keep Python and bundle an interpreter | Least work | Users still carry an interpreter; packaging per platform |
| Write the engine in Go with the installer | One toolchain | Same port; weaker control over directory-relative file operations |
| Carry the signed transaction design into Rust | Matches the first plan | Thousands of lines for a model ADR-0007 dropped |

## 4. Security (against the baseline)

The Rust engine keeps every protection the Python engine has: directory-handle traversal that never follows links, size, entry, depth and time limits, secret detection with paths withheld, preview before any write, plan binding and stale-plan refusal, private receipts outside the target, exclusive publication of new files, single-use recovery plans, and GitHub read-back before and after a change. It runs no project code. It contacts the network only in `host` and `host-rollback`, only `api.github.com`, with no redirects, a 5-second timeout and at most 20 requests.

## 5. Privacy

Fixtures are synthetic. Receipts stay outside the project and out of logs. No credential is accepted as an argument; `GH_TOKEN` is read from the environment.

## 6. Reliability

The receipt is reserved before the first write, and a missing final audit means inspect before retrying. Nothing retries automatically. Both engines read and write the same receipt format, so either can undo an install made by the other during the switch.

## 7. Accessibility

The command line keeps plain text and `--json` output and has no interactive prompts. The Terminal Installer's accessibility rules are in ADR-0007.

## 8. Measures

Before the switch: identical results to the Python engine on the comparison suite, the command-line suite passing against the Rust binary, and the release binary's size and start-up time recorded in the release notes.

## 9. Consequences

The Terminal Installer stops needing Python at the switch. Maintainers build and attest binaries for each supported platform. The project checker and its CI still need Python.

## 10. Plan

| Stage | Work | Exit evidence |
|---|---|---|
| 1. Port (PR #52) | Rust engine with every command; delete the signing-era Rust code | A side-by-side comparison with Python and the command-line suite pass against Rust on Linux and macOS (REQ-006 AC-2, AC-3, SEC-1, SEC-2, AC-5, SEC-3) |
| 2. Switch (PR #54) | `jpao` is one program, the installer with the engine embedded; releases build and attest it for four platforms; the Python engine is removed, and its results are kept as a recorded reference | AC-1, AC-4, AC-6 |

If stage 2 shows a difference, keep Python in the installer until it's fixed. Never move an install that's in progress from one engine to the other.

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-006](../requirements/REQ-006-rust-engine.md) | AC-2, AC-3, AC-5 | Port and parity |
| 2 | REQ-006 | AC-6 | Installer |
| 3 | REQ-006 | SEC-2, SEC-3 | Confirmation and GitHub sign-in |
| 4 | REQ-006 | AC-1 | Platforms |
| 5 | No requirement: unchanged project checker | — | Separate decision if ever needed |
| 6 | REQ-006 | AC-4 | Release attestation |

## 12. Reviews

The [original review](../research/2026-12-17-adr-0006-review/README.md) and the [security review](../research/2026-12-17-adr-0006-review/security.md) assessed the signed design. Their findings on traversal, limits, plan binding and recovery are kept in §4. Their findings on signatures no longer apply.

## 13. Owner decisions

2026-12-17: move the engine to Rust, keep the Go installer, no GUI. 2026-12-18: drop owner signing (ADR-0007), Linux and macOS first with Windows later, remove the Python engine once the switch is done.

## 14. References

[Rust engine](../../engine/README.md) · [Recorded reference](../../engine/tests/reference.py) · [Command-line suite](../../scripts/test_portable.py) · [Installer](../../terminal/README.md)

## 15. Amendments

| Date | Decision | Effect |
|---|---|---|
| 2026-12-17 | Owner approved the migration after the feasibility proposal | Read-only comparison became the first gate |
| 2026-12-18 | Port without signing, two stages, remove Python after the switch | Replaces the five-stage signed plan and the owner drill |

## 16. Implementation notes

Stage 1: [`engine/src`](../../engine/src/main.rs) ports the Python modules one to one (`check`, `policy`, `project`, `transaction`, `host`). GitHub calls go through a small `Api` trait so the tests use a fake GitHub.

Stage 2: the Go program embeds the engine and passes every non-interactive use straight to it, so people and agents use one download. Before removing Python, its results for 140 cases were recorded in `engine/tests/reference.json`; CI and every native release build compare against them. The project-side checker and its workflow moved to `engine/templates/`. `./jpao` in a checkout builds the engine with cargo when its source changes.
