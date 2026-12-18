# Security review of the accepted Rust migration

> **Historical.** This review assessed the signed Rust design. Its code was removed when owner signing was dropped (ADR-0007) and the engine was ported again (ADR-0006, 2026-12-18). The files named below are in git history before that change.

A separate Codex reviewer compared [ADR-0006](../../adr/0006-rust-engine.md) and [REQ-006](../../requirements/REQ-006-rust-engine.md) at 6f8d447 against the existing implementation. The reviewer requested changes to the gates for production use. These are design findings, independent of the earlier trial review.

| Priority | Finding and reference | Required evidence |
|---|---|---|
| High | Host rollback wording could allow automated deletion. [Host operations](../../../scripts/portable/host.py) only inspect rollback. | SEC-3 requires no mutation, owner action and read-back. |
| High | Ordinary local rollback approval alone cannot retire CI. [Recovery](../../../scripts/portable/transaction.py) checks clearance separately. | SEC-2 and AC-5 require plan-bound retirement clearance and negative tests. |
| High | Interface parity could give the AI Agent trusted-runner privileges. [Bootstrap](../../../BOOTSTRAP.md) separates these identities. | AC-6 separates preview-only tests from independent CLI review and trusted execution. |
| Medium | Recovery tests omitted simultaneous replay and incomplete audits. [Transactions](../../../scripts/portable/transaction.py) reserve private receipts. | AC-5 adds exclusive consumption, generation retention and pending-audit inspection. |

Scope is static design only. These controls must be demonstrated in the Rust implementation before cutover.

On re-review the independent reviewer approved the revised migration design and cleared all four design findings. Production use still requires implementation review, passing security and recovery tests and owner release approval.

## First implementation review

The independent reviewer requested two changes to [the isolated assessment component](../../../engine/README.md). Python recognizes payment signals in descriptions containing dotted or dotless I and certain combining marks that the Rust pattern engine can miss. The component rejects non-ASCII descriptions before recommending a tier until equivalent matching is proven. The second finding concerned low-risk evidence observed in the repository. The component now considers declared and observed facts together when determining follow-up questions.

The reviewer cleared both changes for isolated development on static re-review. Local Linux tests covered all three Unicode examples, 14 capabilities across five declared and observed combinations, nine tier combinations and eleven synthetic trees. A Linux syscall trace of one sample showed no network activity, file creation or child process. This sample does not establish sandbox enforcement. Full Unicode support, independent repository discovery, macOS verification and the remaining production gates are outstanding.

## Phase 2B · Repository discovery

A separate Codex reviewer compared the development scanner with the Python reference and requested four changes. The reviewer cleared all four on static re-review of the implementation and regression tests for development use.

| Priority | Finding | Change and test |
|---|---|---|
| High | New Unicode letters can hide a risk keyword recognized by older Python. | Limit word classification to the Unicode 14 age cutoff. Test U+1C89 following a payment keyword in both descriptions and README evidence. |
| High | Case aliases can hide an existing profile on case-insensitive volumes. | Refuse ambiguous metadata names and check canonical presence relative to open directories. Test a renamed Advanced record. |
| Medium | Skipped Git metadata can hide incomplete discovery. | Check bounded HEAD and ref files without following links or invoking Git. Exercise oversize, linked, traversal and linked-worktree cases. |
| Medium | Positional arrays and signed version segments could be misread as valid records. | Require object shapes, decimal segments and safe path components. Test invalid nested records and directory names. |

[Discovery tests](../../../engine/tests/parity.py) exercise Rust directly against synthetic directories. CI runs the component on Linux and macOS. The static verdict does not certify platform runs, exact Unicode equivalence across Python releases, transaction safety or production readiness.

## Phase 2C · Inert plans and local diagnostics

The independent Codex reviewer requested changes to the read-only implementation. The final static review cleared all findings for development use only.

| Finding | Resolution and regression evidence |
|---|---|
| High · Compact metadata could expand before the size check. | Stream pretty JSON to a bounded encoder that caps escaped output at 2 MiB including the newline. A deeply nested fixture must fail without a plan. |
| Medium · Rust and Python split risk-register rows differently. | Handle Python line separators, including U+2028, U+0085 and bare carriage returns. Reject malformed rows. |
| Medium · Numeric metadata could produce different plan hashes. | Refuse floating point and out-of-range integers before computing the manifest digest. Test a small exponent and an oversized integer. |
| Follow-up · A required cell containing only U+001F could appear populated. | Trim the unit separator from rows and cells. Test an otherwise valid record with a blank owner. |

The author ran [comparison tests](../../../engine/tests/parity.py) and traced the release build on Linux with temporary targets. Eight sampled invocations, including refusal of a promotion on an Advanced installation, left file contents, modes and modification times unchanged. The traces showed no network activity or child processes. These samples do not establish enforcement under all inputs.

The Rust process supplies no external proof, candidate identity, receipt, approval or release authority. Signed plans, writes and recovery require separate implementation and review.

## Phase 3A · Local transaction fixtures

An independent static review requested two changes before accepting the
test-only runner (`engine/src/discovery/plan/transaction.rs`).

| Finding | Correction and regression coverage |
| --- | --- |
| High · Resume could consume a generation before detecting newly sensitive or incomplete inputs. | Repeat discovery before authorization. Adding a synthetic sensitive file blocks resume and leaves the marker absent. |
| Medium · Positional JSON arrays could decode as decisions. Clearance could accept a reference containing only U+001F. | Require signed objects and apply Python whitespace rules. Test correctly signed invalid documents and check that refused rollback preserves CI and its generation. |

The reviewer accepted the revised test-only scope. The runner now stages
files in the private vault and retains displaced images for comparison.
The tests (`engine/src/discovery/plan/transaction/tests.rs`) inject
interruptions after staging and before final audit. They do not simulate
power loss during journal writes or prove isolation against hostile writers.

SEC-2 and AC-5 remain pending. Before production, verify trust provisioning,
artifact provenance, receipt path safety outside the fixture, concurrent
edits and crash durability on both platforms. Rehearse prior receipts with
their original verified engine. A Rust refusal of a foreign journal alone
does not prove that recovery works.

## Phase 3B · Implementation evidence

The fixture tests (`engine/src/discovery/plan/transaction/tests.rs`)
exercise digest and owner-key changes, unsafe directories and linked keys.
The runner uses the fixture account as a simulated administrator. A deployed
runner still needs a fixed system root, root ownership and independently
authenticated release assets. No production trust override was added.

The tests interrupt publication after private synchronization, change a file
between the final read and atomic rename, and alter a past signature or audit.
They check that a competing edit survives in the vault and another recovery
cannot proceed. A real Python journal now goes through both Rust refusal and
recovery by the same Python checkout. This covers one engine version.

SEC-2 and AC-5 remain open. The drills do not cover power loss, a hostile
same-account writer, all historical binaries or deployment on an actual
owner runner. Independent review remains required before production use.

## Phase 3C · Verification and abrupt process termination

The administrator preflight (`engine/examples/verify_runner.rs`)
uses fixed system paths and root ownership checks. Offline tests exercise
argument restrictions, ownership, links, digest changes and simulated
attestation results. An independent trusted operator must still verify a
real attested asset on both platforms before any switch.

The fixture runner now receives SIGKILL at three transaction boundaries.
Its parent acquires a new lock, verifies the journal and checks the exact
number of pending writes. It refuses the original approval, resumes partial
work with a fresh signature, inspects the complete but unaudited installation
and exercises rollback. This tests abrupt process loss on a running host.
Power loss, independent implementation review and owner release approval
remain outstanding. SEC-2 and AC-5 remain open.

## Phase 4A · Read-only host fixtures

The offline host tests (`engine/src/discovery/plan/transaction/host/tests.rs`)
use disposable keys and synthetic responses. Wrong signers, signature
namespaces, dates, origins and repositories fail before the first read.
The inspector rejects combined rules from multiple incomplete sources,
unverified bypass lists, receipt tampering and changed repository IDs.
Rollback accepts no new approval and exposes no mutation operation.

The Rust fixtures use exact 40- or 64-character commit IDs, conservative
branch syntax and a Rust-specific receipt domain. They compare policy
semantics with Python. Receipt compatibility is outside this drill.
SEC-3 remains open pending producer verification, separately authorized
mutation, partial failure and retry checks, and an authorized disposable
host drill. The Phase 3 production gates remain open.

## Phase 4B · Simulated enforcement

The enforcement tests (`engine/src/discovery/plan/transaction/host/enforcement/tests.rs`)
use disposable Ed25519 keys and in-memory GitHub responses. They exercise
wrong signature roles, stale or mismatched evidence, altered producer files,
missing code owners, unexpected jobs, potential duplicate rules and drift
during review. These failures must leave no host reservation or write.

After a simulated create, the runner checks the returned ID against the
effective branch rules and full policy. A lost response leaves an inspection
record. Seeing an identical ruleset later cannot establish ownership.
A stored conflicting ID, added bypass, changed revision or delayed visibility
prevents a confirmation audit. Recovery performs no second create.

SEC-3 remains open. The simulator supplies decoded records and run evidence.
A live adapter still needs bounded transport, validated response decoding
and a separately authorized disposable host drill. No production authority
or independent security sign-off is implied by the offline results.

## Phase 4C · REST response validation

The transport fixtures (`engine/src/discovery/plan/transaction/host/enforcement/transport/tests.rs`)
exercise a signed Advanced plan with synthetic REST bodies and a single
simulated POST. Negative cases include origin and repository mismatch,
redirects, ambiguous JSON, oversized bodies, changed file metadata,
incorrect job identity and a rerun during approval. Rechecking the run
and attempt keeps the Advanced path within the 20-request budget. The
fixture receipt domain advances to v3 to bind those identifiers.

The HTTP client uses ureq with rustls and the AWS-LC native provider as
development dependencies. They are absent from the normal engine dependency
tree. The tests do not exercise a real TLS connection or demonstrate GitHub
permissions. SEC-3 remains open pending independent review and an authorized
[disposable repository drill](../../../engine/README.md).

## Phase 4D · Independent host security review

A separate Codex reviewer statically reviewed the Phase 4C implementation
at `86c0dd1` and rechecked the remediation. The reviewer accepted continued
offline testing. No live request, credential inspection or mutation formed
part of that review.

| Finding | Remediation | Regression evidence |
| --- | --- | --- |
| A new transport could replay a previously signed reservation. | Exclusively publish and sync a plan-bound attempt marker before submission. | A fresh session submits zero requests to create another rule after success or a redirect. |
| Rollback guidance could imply ownership from approval alone. | Require the same private journal, matching response and audit, active policy and exact reviewed settings. | Lost response, renamed rule and missing evidence yield no removal candidate. |
| A name-based endpoint can refer to a different repository between reads and submission. | Require a signed, time-limited credential permit and check the repository ID. Require independent issuer verification and a change freeze. | Reject wrong ID, signer, scope, digest, expiry and missing freeze confirmation. |

The reviewer also recommended signing the digest of the malformed token
in the CRLF regression. The test now reaches credential validation. The
author added a cross-owner regression. The reviewer rechecked both tests and the drill checklist.

**Live validation remains blocked.** The drill permit records owner claims.
Only the issuer can enforce single-repository credential scope. SEC-3
requires [owner-controlled validation](../../../engine/README.md) with a
reviewed live entry point, explicit permission and redacted results. This
review does not cover production cutover or close the local recovery gates.

## Phase 4E review

Independent static review found incomplete local evidence validation and an
incompatible Git checkout assumption. Preflight now shares the plan checks,
rejects Git metadata and requires a reviewed text export. Offline regressions
verify zero requests on refusal. Reports distinguish attempt reservation
from transmission. The follow-up review cleared offline testing only.
Live validation requires independently verified provenance, an isolated
runner, a single-repository credential, a freeze and owner authorization.
See the operator guide (`engine/OWNER-DRILL.md`).
