# ADR-0007: Guide owner verification in the Terminal Installer

**Status:** Accepted · Managed onboarding only. Individual signing deferred.
**Date:** 2026-12-18
**Deciders:** the owner. Written with Codex.
**Builds on:** [ADR-0005](0005-project-independent-initialization.md) and [ADR-0006](0006-rust-engine.md)
**Serves:** [REQ-006](../requirements/REQ-006-rust-engine.md)

## 1. Context

A first-time user selected Moderate on a blue terminal. The main action was hard to read. A missing public key closed the installer with a request to inspect a nonexistent receipt. Registration, approval and recovery were presented together even though only registration needed attention.

## 2. Decision

1. Keep setup inside the review flow. Offer new key guidance, existing key guidance, administrator instructions, a single-computer explanation, retry and return. Keep the tier and preview on return. Recompute the plan after preparing recovery.
2. Keep Managed as the only installation model. The owner holds the signing key separately. An administrator registers the public key on the isolated installation computer. The Playbook Engine independently verifies authorization. The Terminal Installer cannot grant it.
3. Define Individual as a candidate for solo developers. Allow previews today. Defer local approval pending a reviewed isolation design, tests and a new owner decision. Never infer a weaker model from an absent key, project contents, selected tier or environment.
4. Surface the receipt only when relevant. Explain recovery before setup, show the planned path at review and direct the user to an existing receipt after an error. Preserve checks for interrupted installation.

## 3. Options considered

| Model | Experience | Security decision |
|---|---|---|
| Managed | Separate signing computer and isolated installation environment. One-time public key registration. | Supported for local initialization. |
| Individual | Local approval using an OS-protected signing service and an independent confirmation surface. | Candidate only. A process running as the developer can request signatures or replace a user-writable installer. |
| Automatic enrollment | First key presented by the installer becomes trusted. | Rejected. An untrusted process could choose its own authorizer. |

## 4. Security (against the baseline)

The menu reads the fixed registration location. Its checks are advisory. No project key, flag, environment variable or pasted credential can establish trust. A successful retry returns to review. The engine checks the exact plan, private receipt, signature and expiry before writing. Supplier access, GitHub changes and release remain separate. No delegated signing for the AI Agent.

For Individual, require a protected verifier and authenticated approval surface that binds the operation, target, files, modes, receipt and digest to explicit user presence. Demonstrate that an agent with the developer's workspace access cannot alter what the owner sees, enroll a key, sign silently, replay a decision or access recovery data. A hardware-backed key alone cannot prevent misleading approval prompts. Define revocation, lost-device recovery and migration of existing receipts before implementation.

## 5. Privacy

Never ask for credentials in the setup menu. Do not display key contents, approval codes or receipts in diagnostics. Keep the recovery directory outside the project. Review paths may identify the local user.

## 6. Reliability

Missing or unsafe registration prevents guided preparation. Retry checks the fixed path again. Failed writes retain the original recovery record. A registration check never substitutes for signature verification.

## 7. Accessibility

Pair text accents with a dark backing. Keep the selection marker, explicit actions and progress labels in monochrome. Support arrows, Enter, Escape and quit at 52 × 17 and larger.

## 8. Measures

Check setup at 52 × 17 and 126 × 44. Verify zero target changes on missing registration, preserved selection on return and no receipt advice for a nonexistent file.

## 9. Consequences

Owners can recover from incomplete setup without restarting the installer. Managed still requires one-time administrator involvement. Individual users can preview or use a separate isolated installation environment.

## 10. Plan

Ship the guided Managed screens before Phase 5. Retain the original command-line interface. Review Individual separately. Roll back the UI independently of the engine and keep the original receipt and installer for in-flight work.

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-006](../requirements/REQ-006-rust-engine.md) | AC-6, SEC-1 | Inert setup and preview |
| 2 | REQ-006 | SEC-2, AC-6 | Managed owner approval |
| 3 | REQ-006 | AC-4, AC-6 | Individual decision gate |
| 4 | REQ-006 | AC-5 | Recovery guidance |

## 12. Reviews

Design security review by the implementing assistant. Same-account signing with a local file key fails the isolation requirement. A malicious process could invoke the signer, replace a writable verifier or read recovery data. Individual remains blocked. Managed changes only onboarding. Independent review remains required before cutover.

## 13. Owner decisions

Improve the Terminal Installer experience before Phase 5 and preserve the existing guarantees. No approval for a local signing exception is implied.

## 14. References

[Trust and recovery](../../BOOTSTRAP.md) · [Terminal Installer](../../terminal/README.md)

## 15. Amendments

Record any decision to enable Individual here with the reviewed security evidence.

## 16. Implementation notes

[Setup screens](../../terminal/setup.go) and [regression tests](../../terminal/setup_test.go) cover the Managed guidance. The live GitHub drill remains separate.
