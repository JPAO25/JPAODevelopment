# ADR-0007: Install with an explicit confirmation, not signing keys

**Status:** Accepted · revised 2026-12-18 (§15) · Implemented; not yet verified by hand ([checklist E](verify-by-hand.md#e-adr-0006-and-adr-0007-download-jpao-install-protect-and-undo))
**Date:** 2026-12-18
**Deciders:** the owner. Written with Codex; revised with Claude.
**Builds on:** [ADR-0005](0005-project-independent-initialization.md) and [ADR-0006](0006-rust-engine.md)
**Serves:** [REQ-006](../requirements/REQ-006-rust-engine.md)

## 1. Context

The first version of this decision made every install wait for an owner signature made on a separate computer, with the public key registered by an administrator on the installation computer. On 2026-12-18 the owner couldn't install into his own sandbox because that registration was missing.

The playbook's job is to be installed by its users. Installing it should feel like installing any other developer tool. Signing on one computer doesn't stop an agent running as the same user, who can already edit the files and run git. The protection that matters for shared code is on the code host: pull requests, required checks, and only the owner merging and releasing.

## 2. Decision

1. **Confirm the exact plan.** The engine previews, then applies only with `--approve PLAN_ID`. The ID binds the target, files, modes, receipt path and revision, so any change after the preview refuses the write.
2. **Drop owner signing for user actions.** No signing keys, separate computers, virtual machines or administrator passwords for installing, recovering, applying GitHub protections or checking release readiness.
3. **Use the code host's own authorization.** GitHub changes use the user's GitHub sign-in (`GH_TOKEN`) plus the same confirmation. The release decision is a protected `production` environment where the owner is the required reviewer. Release evidence is the owner's own reviewed record, passed with `--evidence`.
4. **Keep recovery automatic.** A private receipt is written under `~/.jpao/receipts/` before any change, unless the user names another private path.
5. **Keep signing our releases.** Users verify the installer and engine they download against the release workflow's build attestation. That's the publisher's job, not the user's.
6. **Keep the three tiers unchanged.** Stop the Keychain, Secure Enclave and Touch ID evaluation.

## 3. Options considered

| Option | Experience | Decision |
|---|---|---|
| Explicit confirmation of the plan ID | One computer, preview then confirm | Chosen |
| Optional "Managed" signing alongside it | Two models to document, test and port to Rust | Dropped: no current need. Git history keeps the code if a team or client ever requires separate approvers |
| Owner signing on a separate computer for everything | Separate signing computer, admin-registered key | Replaced: it blocked the owner and didn't stop a same-user agent |
| OS-protected local signing (Keychain, Secure Enclave) | Biometric prompt | Stopped: another credential that can't prove which change was reviewed |

## 4. Security (against the baseline)

**The accepted risk.** A process running as the user, such as an AI agent, can preview and confirm a plan too. That was already true of editing files directly. The controls that hold are on GitHub: required review and checks on the default branch, only the owner merging, and an owner-approved production environment for releases. The guide tells users never to give an agent a token that can administer the repository, and the host preview repeats it.

Still enforced: preview before any write, plan binding and stale-plan refusal, refusal of secrets and links, private receipts outside the target, exclusive writes, single-use recovery plans, and GitHub read-back before and after a ruleset change. The engine never removes or edits a rule it didn't add.

## 5. Privacy

Never ask for credentials in the installer. Keep receipts outside the project and out of logs: they hold earlier copies of replaced files. Review paths may identify the local user.

## 6. Reliability

The receipt is reserved before the first write, and a missing final audit means inspect before retrying. Failed writes keep the original receipt. Nothing retries automatically.

## 7. Accessibility

Pair text accents with a dark backing. Keep the selection marker, actions and progress labels readable in monochrome. Support arrows, Enter, Escape and quit at 52 × 17 and larger.

## 8. Measures

Steps to a first install on a fresh computer: install the tool, run it, confirm. Zero target changes on a stale or blocked plan, checked by tests.

## 9. Consequences

The Python and Rust engines and the terminal installer lose their signing code. The Rust engine (ADR-0006) is ported to this model before it replaces Python. Receipts written earlier remain readable.

## 10. Plan

Ship in PR #51: Python engine, terminal installer, tests and docs. Port the Rust engine next, then switch the installer to it (ADR-0006).

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-006](../requirements/REQ-006-rust-engine.md) | SEC-2 | `scripts/test_portable.py` and `terminal/main_test.go` |
| 2 | REQ-006 | SEC-2 | Signing removed; plan binding kept |
| 3 | REQ-006 | SEC-3 | `Host` tests: GitHub sign-in, read-back, agent-token warning |
| 4 | REQ-006 | AC-5 | `AutomaticReceipt` tests |
| 5 | No requirement: unchanged release workflow attestation | — | See BOOTSTRAP, "Trust the installer first" |
| 6 | No requirement: nothing to build | — | Keychain stopped |

## 12. Reviews

The earlier review found that same-account approval fails an isolation requirement. That's true, and §4 records it as an accepted risk rather than a blocker, because the isolation never protected the default branch in the first place.

## 13. Owner decisions

2026-12-18: drop Managed signing ("I don't see a need"), keep signing the playbook's own releases, keep the Go installer, move the engine to Rust, Windows later.

## 14. References

[Bootstrap](../../BOOTSTRAP.md) · [Terminal Installer](../../terminal/README.md)

## 15. Amendments

| Date | Decision | Effect |
|---|---|---|
| 2026-12-18 | Replace owner signing with explicit confirmation, drop the Managed model | Supersedes the original "Managed only" decision and its guided signing screens |

## 16. Implementation notes

Confirmation and receipts: `authorized` and `receipt_path` in [transaction.rs](../../engine/src/transaction.rs). GitHub: `manage` in [host.rs](../../engine/src/host.rs). Evidence: `status` in [policy.rs](../../engine/src/policy.rs). Installer: [main.go](../../terminal/main.go). First shipped in the Python engine (PR #51), ported to Rust in PR #52.
