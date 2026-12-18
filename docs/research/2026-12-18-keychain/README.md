# macOS Keychain evaluation for Individual approval

**Paused (owner decision, 2026-12-18).** Individual installs now need only an explicit confirmation ([ADR-0007](../../adr/0007-owner-onboarding.md) §15), so there is no current need for another credential. Revisit only if a real need appears. Kept below for reference.

## What to investigate first

Can an isolated service show the owner the exact transaction independently of a project-controlled terminal? If not, stop. A successful biometric check proves presence under a device policy. It does not prove which project change a person approved.

| Component | Candidate responsibility | Required proof |
| --- | --- | --- |
| Keychain Services | Limit key references and enrollment metadata to an entitled, signed service. Use device-local storage without synchronization. | An unrelated process, the Terminal Installer and the AI Agent cannot fetch, replace or use the key. |
| Secure Enclave | Create a non-exportable P-256 signing key on supported hardware. | Private material never enters the CLI, environment, logs or receipt. A device without the required support stays in preview. |
| Local Authentication | Require fresh approval for one operation using an explicit biometric policy. | Cancellation, timeout, enrollment changes, lockout and missing biometrics block signing. No implicit fallback. |
| Playbook Engine | Check the exact reviewed transaction and reserve its recovery record before any write. | No alternate writer, replay or reuse across operations, engines or authorization models. |

## Compatibility decision

The [current verifier](../../../scripts/portable/authority.py) and [Terminal Installer](../../../terminal/owner.go) use OpenSSH Ed25519. Secure Enclave P-256 cannot replace that key in place. Do not import an existing owner key, repurpose the Managed signature namespace or silently accept either algorithm. A future proposal must define versioned canonical bytes, an explicit algorithm and operation, a new verification domain, key identifiers and test vectors for both implementations. Keep Managed decisions and recovery available through their original engine.

## Proposed experiment sequence

1. On a disposable Mac account, validate temporary item creation, matching, read-back and deletion with synthetic data. This establishes basic API availability only. Never enumerate existing entries or access developer credentials.
2. Before building an approval path, specify who installs and updates the protected service, how it authenticates callers and how to present a trustworthy review within the no-GUI decision. Consider a separate OS identity for the agent. An access group alone does not prevent modification of user-writable executables or recovery files.
3. Model a transaction bound to the local init operation, verified engine, policy, target identity, revision, tier, every file digest and mode, recovery location, expiry and single-use challenge. The trusted component must recompute and display the transaction independently. Never sign an arbitrary caller-provided digest.
4. Restrict the experiment to inert local fixtures. Exclude GitHub tokens, host changes, supplier authorization, release and real recovery records. Reject any change between display and approval. Test concurrent requests, interruption after reservation and stale decisions.
5. Demonstrate key loss, explicit revocation, independent re-enrollment and recovery of earlier receipts. Prevent a revoked key from authorizing new work. Retain only redacted evidence with OS version, hardware class, build identity and expected versus observed outcomes.

## Exit criteria

Record each test as passed, failed or untested. Require zero unauthorized signatures, writes or disclosures. Obtain independent security review and a recorded owner decision before enabling Individual installation. If isolation or trusted confirmation is infeasible, retain Managed installation and document the limitation.

## Sources

- [Apple Keychain Services](https://developer.apple.com/documentation/security/keychain-services)
- [Apple Secure Enclave](https://developer.apple.com/documentation/cryptokit/secureenclave)
- [Apple Local Authentication](https://developer.apple.com/documentation/localauthentication)
- [Playbook engineering handoff](../../handoffs/2026-12-18-playbook-handoff.docx)
