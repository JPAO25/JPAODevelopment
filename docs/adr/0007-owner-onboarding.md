# ADR-0007: Operating models for installation: Individual and Managed

**Status:** Accepted · revised 2026-12-18: Individual is the default, Managed is optional (§15)
**Date:** 2026-12-18
**Deciders:** the owner. Written with Codex; revised with Claude.
**Builds on:** [ADR-0005](0005-project-independent-initialization.md) and [ADR-0006](0006-rust-engine.md)
**Serves:** [REQ-006](../requirements/REQ-006-rust-engine.md)

## 1. Context

A first-time user selected Moderate on a blue terminal. The main action was hard to read. A missing public key closed the installer with a request to inspect a nonexistent receipt. Registration, approval and recovery were presented together even though only registration needed attention.

On 2026-12-18 the owner couldn't install into his own sandbox, because a public key had to be registered on a separate installation computer. The playbook is meant to be installed by its users. Enterprise-level signing was applied to individual onboarding, and installing should feel like installing any other developer tool.

## 2. Decision

Two operating models, independent of the three tiers. Validate the **engine's integrity** as the publisher (signed releases, provenance, attestation). Authorize the **user's actions** by risk, using the platform's own authentication where one exists.

| Operation | Individual (default) | Managed (optional) |
|---|---|---|
| Analyze, recommend, preview | Automatic | Automatic |
| Install local files | Explicit confirmation of the exact plan ID | Signed authorization |
| Recovery receipt | Automatic, private, under `~/.jpao/receipts/` | Automatic or explicit `--receipt` |
| Rollback, including CI removal | Confirmation of the rollback plan ID | Signed authorization and retire clearance |
| Apply GitHub protections | GitHub sign-in (`GH_TOKEN`) plus confirmation; engine read-back checks kept | Signed supplier, evidence and authorization |
| Change or remove existing protections | Never automated: done by the owner in GitHub | Same |

1. **Individual is the default.** No signing keys, separate computers, virtual machines or administrator passwords. The plan ID binds target, files, modes, receipt path and revision, so confirming it confirms exactly what was reviewed, and any change after the preview refuses the write.
2. **Managed turns on when an administrator provisions** `/etc/jpao/owner.pub` (`/private/etc/jpao/owner.pub` on macOS), or when a signed input is supplied. While that key exists, a missing `--authorization` refuses. It never silently falls back to Individual.
3. **Keep the Terminal Installer simple.** Individual shows Install, Review files and Cancel. The guided signing and registration screens appear only in Managed.
4. **Pause the Keychain, Secure Enclave and Touch ID evaluation** until there's a real need for another credential.

## 3. Options considered

| Model | Experience | Security decision |
|---|---|---|
| Individual (confirmation) | One computer, preview then confirm. | Default. Accepts that a process running as the user can also confirm. |
| Managed (independent signing) | Separate signing computer, administrator registers the public key. | Optional, for teams and unattended agents. |
| OS-protected local signing (Keychain, Secure Enclave) | One computer, biometric prompt. | Paused: adds a credential without proving which change was reviewed. |
| Automatic enrollment | First key presented becomes trusted. | Rejected. |

## 4. Security (against the baseline)

**The trade-off, stated plainly.** In Individual mode, a local confirmation protects less than independent signing against a compromised account or an autonomous agent running as the user: such a process can preview and confirm too. We accept this for individual developers because the same account can already edit the repository directly. The real gate for shared code stays where it was: pull requests, required checks and the owner's merge. Users running unattended agents should keep them on previews or use Managed.

What stays enforced in both models: preview-before-write, plan binding and stale-plan refusal, secret and symlink refusal, private receipts outside the target, exclusive writes, recovery, and GitHub read-back checks. Engine integrity is the publisher's job, through signed releases and provenance (see [BOOTSTRAP](../../BOOTSTRAP.md)).

## 5. Privacy

Never ask for credentials in the setup menu. Do not display key contents, approval codes or receipts in diagnostics. Keep the recovery directory outside the project. Review paths may identify the local user.

## 6. Reliability

Missing or unsafe registration prevents guided preparation. Retry checks the fixed path again. Failed writes retain the original recovery record. A registration check never substitutes for signature verification.

## 7. Accessibility

Pair text accents with a dark backing. Keep the selection marker, explicit actions and progress labels in monochrome. Support arrows, Enter, Escape and quit at 52 × 17 and larger.

## 8. Measures

Check setup at 52 × 17 and 126 × 44. Verify zero target changes on missing registration, preserved selection on return and no receipt advice for a nonexistent file.

## 9. Consequences

Installing works on one computer in a minute. Managed users see no change. The Rust engine (ADR-0006) must reach parity with this model before cutover, including automatic receipts and Individual confirmation.

## 10. Plan

Shipped in one pull request: engine, Terminal Installer, tests and docs. Roll back by reverting it. Receipts written by either model stay readable.

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-006](../requirements/REQ-006-rust-engine.md) | AC-6 | Individual confirmation; tests in `scripts/test_portable.py` (Individual) and `terminal/main_test.go` (TestIndividual) |
| 2 | REQ-006 | SEC-2 | Managed still enforced when provisioned; existing signed tests run in Managed mode |
| 3 | REQ-006 | AC-6 | Installer choices |
| 4 | No requirement: a pause, nothing to build | — | Keychain paused |

## 12. Reviews

The earlier review held that same-account approval fails the isolation requirement. That remains true, and §4 records it as an accepted risk for Individual rather than a blocker. Managed keeps the isolation guarantee.

## 13. Owner decisions

2026-12-18: the owner agreed to every recommendation: Individual as the default, Managed optional, the tiers independent of both models, and the Keychain work paused. "Simplify and get it working."

## 14. References

[Trust and recovery](../../BOOTSTRAP.md) · [Terminal Installer](../../terminal/README.md)

## 15. Amendments

| Date | Decision | Effect |
|---|---|---|
| 2026-12-18 | Individual becomes the default model with explicit confirmation | Replaces "Managed only". The isolation risk is accepted and documented in §4 |

## 16. Implementation notes

Individual: `managed()` in [authority.py](../../scripts/portable/authority.py), `receipt_path` in [transaction.py](../../scripts/portable/transaction.py), and `managedMode` in [owner.go](../../terminal/owner.go). [Setup screens](../../terminal/setup.go) and [regression tests](../../terminal/setup_test.go) cover the Managed guidance.
