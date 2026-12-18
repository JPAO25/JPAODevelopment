# Playbook Engine migration

[ADR-0006](../docs/adr/0006-rust-engine.md) · [Acceptance criteria](../docs/requirements/REQ-006-rust-engine.md) · [Security review](../docs/research/2026-12-17-adr-0006-review/security.md)

The Phase 2C development binary discovers repositories, recommends a tier, previews file changes and checks existing installations offline. The production CLI and AI Agent continue to use Python. All plans are inert. The default build cannot approve or apply changes, run project code or contact GitHub.

## Inspect a repository

Build in a trusted checkout outside the target using rustup on Linux or macOS. The initial fetch needs network access. From the engine directory run

```sh
cargo fetch --locked
cargo build --frozen
echo '{"schema":1,"policy":1,"description":"Public service with accounts"}' |
  target/debug/jpao-assess discover /absolute/path/to/project
```

Use a physical absolute directory path without symlinks. Provide one JSON object on stdin, up to 65,536 bytes including whitespace. Only schema and policy are required. The optional description and declared capability list add evidence. The optional requested tier can raise the minimum. Use Foundation, Moderate or Advanced. Discovery derives the current profile and observed capabilities directly from disk.

The reply includes components, observed facts, inventory limits, withheld secret warnings, current profile, risk recommendation and selected tier. A previously installed higher tier takes precedence. The preview_only flag is always true. Exit 0 can include an incomplete assessment. Treat discovery_blocked as a hard stop. A clear inventory still requires a separate file conflict check, full plan and signed authorization before installation. Exit 2 indicates a refused request or scan. Treat every path as untrusted when displaying JSON.

## Preview changes and diagnose an installation

Use the same JSON input format with a command and an absolute target path. For example, from the engine directory run

```sh
echo '{"schema":1,"policy":1,"description":"Service with accounts","github":true}' |
  target/debug/jpao-assess init /absolute/path/to/project
echo '{"schema":1,"policy":1}' |
  target/debug/jpao-assess check /absolute/path/to/project
```

| Command | Result |
|---|---|
| `recommend`, `reassess` | Compare the recommended or requested profile to the current files. |
| `init`, `upgrade`, `promote` | Preview before and after SHA-256 digests and modes, preserved seeds, conflicts, required and deferred controls. Optional `github: true` includes the local workflow. Promotion requires a higher tier. |
| `check` | Check installed controls and their base copies, risk register, exceptions and tier drift. Exit 1 means local errors. |
| `status`, `doctor` | Show local installation health, blockers and outstanding evidence. Inspect `errors` even on exit 0. |

Diagnostics use installed facts and reject hypothetical overrides. Treat `plan_blocked` as a stop signal. No response grants authority. The Rust process never accepts approval, receipt or proof arguments. It omits approval and candidate IDs. Evidence is null and release remains blocked or pending review. Only the trusted production process can verify external evidence.

The planner reads only the scanner's captured files for known template destinations. It refuses unsafe control replacements and metadata that cannot be serialized reliably within 2 MiB, including floating-point values and integers outside the supported 64-bit range. Use calendar dates in YYYY-MM-DD form for risk and exception checks. The status report has a size budget and refuses excessive expansion.

## Safety and compatibility

- Directory handles pin each traversal step. Links are never followed. Ordinary links, special files and files over 2 MiB are skipped and flagged. Evidence text is limited to 64 KiB. Discovery enforces the reference entry, depth and aggregate byte limits and checks a ten-second budget between entries. Use a process timeout for stalled filesystems.
- Invalid UTF-8 filenames, ambiguous metadata casing, unsupported installation records and unsafe Git references cause refusal. Linked worktrees report an unknown revision. Verification of managed files, snapshot hashes and installation conflicts belongs to the next phase.
- Matching handles Unicode descriptions and evidence, including dotted and dotless I, long S, the Kelvin sign and combining marks. Word boundaries use the Unicode 14 age cutoff for Python 3.11 compatibility. Newly assigned letters can produce more conservative results than newer Python releases. Exact cross-version parity remains a production gate.
- The original no-argument assessment harness still accepts explicit observed, current and incomplete inputs. Those are synthetic test inputs. The discover command refuses them.

## Verify

```sh
cargo fmt --check
cargo clippy --frozen --all-targets -- -D warnings
cargo test --frozen
python3 -IB tests/parity.py
```

The comparison suite requires Python 3.11+ and the debug build. Eleven synthetic trees retain frozen digests for the full Python reference field list in REQ-006. Rust independently inspects each tree. The suite compares components, current profile, six assessment fields, limits, sensitive findings, entry counts and bytes read. The same fixtures compare all REQ-006 plan fields including file digests. Additional tests cover local control states, drift, malformed inputs, filesystem hazards and template catalog consistency. Review changes to the pinned policy, discovery configuration and reference digests before accepting them.

## Phase 3A · Security and Recovery fixtures

Run `cargo test --frozen transaction` after the locked fetch. Tests need
`/usr/bin/ssh-keygen` with SSH signature support. Each fixture creates a
temporary private directory with a disposable Ed25519 key, an owner journal
and a repository. The test harness signs decisions. The runner only verifies
them. Both the writer and its SSH dependency are excluded from normal builds.

The fixture binds the exact images and modes, request, executable digest,
target and receipt identities, inventory and Git metadata to a Rust-only
plan. It reserves the journal before changing files. Recovery reads the
original signed plan, checks pending files and requires a new signature
for each generation. Hosted CI removal also requires a separate signed
retirement decision. A missing final audit requires inspection, even when
there are no pending changes. Rollback restores files and leaves created
directories in place.

This exercises small UTF-8 repositories on a single filesystem under an
exclusive cooperating writer. It does not establish production key trust,
binary provenance, host clearance or recovery from every crash point.
Keep the original verified Python Playbook Engine for Python receipts.

## Phase 3B · Trust and recovery drills

Run the same transaction tests with Python 3.11+ available as `python3`.
The [legacy drill](tests/legacy.py) reuses the reference engine's temporary
owner and real OpenSSH signatures. Python creates a receipt. After one
output is removed, Rust refuses recovery and Python resumes and rolls back.
Never translate receipts or retry a failed write in another engine.

The simulated administrator provisions an owner public key and executable
digest under a private replica of the platform trust directory. The runner
rechecks both at lock acquisition. No system keys or trust paths change.
Before a release, independently authenticate the executable as described in
[the bootstrap guide](../BOOTSTRAP.md). A self-measured test executable
cannot prove its provenance.

Receipts, recovery markers and audits are synced privately before exclusive
publication. A crash can leave private pending files. Keep the whole vault
for inspection. Each new decision binds the preceding signed plans and
audit states. Missing intermediate generations, invalid proofs, mismatched
audits and unexpected displaced bytes stop recovery. A late edit may already
have moved to the vault when the runner detects it. Inspect the preserved
image before any manual repair. Keep other writers out of the target.

## Phase 3C · Administrator preflight

The [standalone verifier](examples/verify_runner.rs) checks a staged Rust
candidate without running it. It is separate from the offline Playbook
Engine. Only the administrator preflight contacts GitHub. Production still
uses Python. The current release workflow does not publish a Rust engine.
Until there is an attested asset, expect verification to refuse a local build.

1. On a trusted build machine, review the verifier source and locked dependencies.
   Build from the engine directory with `cargo build --frozen --release --example verify_runner`
   after the locked fetch. Transfer the verifier through an independently
   trusted channel. Never bootstrap it with the candidate it checks.
2. An administrator stages files in a dedicated root-owned directory at
   `/etc/jpao` on Linux or `/private/etc/jpao` on macOS. Use physical
   directories with mode 0755 and no writable ACLs for other accounts.
   Preserve existing trust material. Do not let an installer provision keys.
   Use regular single-link files owned by root. Keep this directory free of
   GitHub CLI configuration and credentials.

   | File | Mode | Source |
   | --- | --- | --- |
   | `owner.pub` | 0644 | Independently confirmed Ed25519 owner public key |
   | `engine.sha256` | 0644 | Independently authenticated lowercase SHA-256 digest, one line |
   | `jpao-assess` | 0755 | Unmodified candidate for this platform |
   | `gh` | 0755 | Independently verified GitHub CLI with attestation support |

3. Independently confirm the full release commit on main. Run the trusted
   verifier as an unprivileged operator outside the target. Provide a
   short-lived read-only `GH_TOKEN` through the runner's secret store if
   required. Do not give the token to an AI Agent.

   ```sh
   /trusted/path/verify_runner "$REVIEWED_COMMIT"
   ```

   Require exit code zero. The verifier checks the pinned digest before and
   after GitHub CLI verifies the repository, release workflow, main reference,
   reviewed commit, SLSA provenance and hosted runner. Missing trust inputs,
   unsupported CLI flags, timeouts and failed verification stop the check.
   A successful check grants no approval to write. It does not validate
   scanner identity or authorize cutover.

Run `cargo test --frozen --example verify_runner` for offline policy tests.
Run `cargo test --frozen killed_writer_recovery` to kill disposable child
writers after reservation, after one write and before the final audit.
The parent reopens each vault, checks replay refusal and recovers with fresh
decisions. A complete installation with a missing audit requires inspection.

## Phase 4A · Offline GitHub inspection

Run `cargo test --frozen transaction::host` from this directory. The
[inspector](src/discovery/plan/transaction/host.rs) accepts a
fixture reader with no write operation. It requires a current, signed
`jpao-supplier` decision for the exact repository and GitHub API origin
before the first read. Each inspection permits at most 20 reads.

The inspector checks the default branch and revision. It reports protection
only when one active branch ruleset supplies the required reviews, strict
GitHub Actions baseline check, deletion protection and force-push protection
without bypass actors. Advanced also requires code owner review. The tests
compare the settings and 39 policy variations against the Python reference.

Rollback inspection rejects approval arguments and checks the original
signed fixture plan against the local target and current repository identity.
Only the owner may compare the prior state, remove the unchanged added ruleset
in GitHub and verify the remaining rules before local CI removal. Release stays
blocked. This drill uses synthetic receipts and no GitHub credentials.
Production host operations remain on Python.

## Phase 4B · Offline enforcement and recovery

Run `cargo test --frozen host::enforcement` to exercise the
[simulated host](src/discovery/plan/transaction/host/enforcement.rs).
Its only mutation creates one ruleset. No network client or token is used.
The fixture checks the signed supplier permission, owner evidence and
separate plan approval. It compares the local and simulated remote
installation record, workflow and checker, requires a successful baseline
push job and checks Advanced code owner evidence. The plan binds the
target snapshot, branch revision, producer evidence and ruleset inventory.

The runner repeats the checks before reserving a private host receipt.
A receipt blocks another create attempt. Read-back accepts only a reader
and checks the same repository, revision and effective policy.

| Result | Meaning |
| --- | --- |
| Confirmed | The stored creation response and exact active ruleset agree. A private audit records the plan and ID. |
| Observed | The intended protection exists but there is no creation response. The owner must verify who created it. No confirmation audit is written. |
| Unconfirmed | The write or read-back is uncertain. Inspect the receipt and GitHub before considering any further action. |

No result authorizes release or automated removal. Only the owner can
remove a verified, unchanged addition in GitHub. The test receipt format
uses a separate v2 domain and cannot authorize production operations.

## Phase 4C · GitHub REST transport

Run `cargo test --frozen transport` after the locked fetch. The Rust
[adapter](src/discovery/plan/transaction/host/enforcement/transport.rs)
is compiled for tests and the opt-in owner drill. Tests inject synthetic responses. No test
requires credentials or contacts GitHub. The production CLI stays on Python.

The adapter fixes the HTTPS origin, disables proxies and redirects, and
requires explicit credentials. It refuses paginated responses, duplicate
JSON keys, unexpected statuses and responses larger than 2,000,000 bytes.
Each request has a five-second timeout. Each authorized session allows
20 requests. Use separate preview and enforcement sessions.

For Advanced, enforcement spends ten requests on the initial inspection,
five on rechecking mutable state, one on creation and four on read-back.
File reads use the reviewed commit. A changed branch, workflow run or
attempt, inventory, effective policy or local snapshot cancels the write.
Only the signed policy in the reserved receipt can be submitted. A lost
response requires a new read-only inspection. Never replay the POST.

### Disposable repository drill checklist

The live drill is pending. See the [Phase 4E operator guide](OWNER-DRILL.md).

1. Have the owner designate a disposable repository, confirm its numeric
   ID, default branch and revision, and record its existing rules. Establish
   independent workflow protection and successful push and pull request runs.
2. Require current signed supplier permission before any contact. Keep
   short-lived, repository-scoped credentials on the isolated runner.
   Review the exact producer evidence, proposed settings and receipt path
   before obtaining separate host approval.
3. After review of the live entry point, allow at most one additive
   ruleset. Compare the creation ID with the effective policy and verify
   a failing pull request is blocked. Stop on any uncertain response.
4. Retain redacted evidence of the run, attempt, policy digest, request
   counts and outcome. Exclude tokens, response bodies and private receipts.
   Only the owner may remove the unchanged addition in GitHub after comparing
   prior settings. Verify the remaining rules before local CI rollback.

## Phase 4D · Owner readiness review

**Offline review.** The default build has no host command. Run
`cargo test --frozen host::` to exercise the review findings with simulated
responses. The following conditions apply before a future live drill.

1. The owner designates a disposable repository. Independently record its
   numeric ID, full name, branch, revision and existing rules. Freeze renames,
   transfers, deletion, recreation, branch changes and concurrent settings
   edits until verification and cleanup finish. Abort if the freeze breaks.
2. On an isolated runner, verify the issuer's record for a short-lived
   credential restricted to that single numeric repository ID. Confirm
   minimum read permissions and ruleset administration only for the approved
   change window. Never substitute an account-wide token. A signature cannot
   narrow the actual privileges. Do not supply a token to an AI Agent.
3. The owner signs the exact UTF-8 JSON permit with the OpenSSH namespace
   `jpao-drill`. Keep it private. It must contain only the following fields.

   | Field | Required value |
   | --- | --- |
   | `repo`, `repositoryId` | Exact full name and positive numeric ID |
   | `tokenSha256` | Lowercase SHA-256 of the exact credential bytes |
   | `singleRepository`, `changeFreeze`, `disposable` | All three confirmed and set to true |
   | `issued`, `expires` | Integer Unix seconds, valid now for a window of at most 900 seconds, within the credential lifetime |

4. Keep the permit separate from the supplier decision, producer evidence
   and plan approval. Verify the current repository identity before any
   further reads. A mismatched ID or expired permit stops the drill.
5. Keep the whole private vault. The exclusive `host.attempt` marker
   precedes submission and survives lost responses. Never delete the marker
   to retry. If a result is uncertain, inspect without submitting again.
6. Only the owner may consider removal after the journal, creation response,
   confirmation audit and current effective policy all agree. A null
   candidate means stop. Verify the prior settings and remaining protections
   in GitHub, revoke the credential, then end the freeze. Record only
   redacted evidence. Exclude the permit, credential digest and vault.

A live drill still requires a reviewed live entry point and separate owner
authorization. Completing this checklist alone grants no authority.
