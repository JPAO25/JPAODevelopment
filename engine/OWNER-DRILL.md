# Phase 4E · Owner GitHub drill

Experimental, unreleased. The Terminal Installer and AI Agent still use Python.
The default Rust build is offline. This guide grants no live authorization.

## Prepare the disposable repository

1. Use a dedicated GitHub repository with no secrets or production resources.
   Install the Playbook with GitHub Actions using the existing Python installer.
   Merge the baseline and wait for the push workflow to succeed at the default
   branch head. The drill compares `.playbook.json`, `.github/workflows/playbook.yml`
   and `.playbook/check.py` with that revision. Advanced needs CODEOWNERS.
2. Complete the [owner checklist](README.md#phase-4d--owner-readiness-review).
   Independently verify the numeric ID, revision, permissions and existing
   protections. Freeze changes through cleanup. Stop if identity or scope changes.
3. On an isolated trusted builder, fetch locked dependencies and run
   `cargo build --release --frozen --features owner-drill --bin jpao-assess`
   from engine. Independently verify source, artifact provenance and digest
   before installation. A local build or matching digest alone is insufficient.

## Provision outside the repository

An administrator controls `/etc/jpao` on Linux or `/private/etc/jpao` on macOS.
Use root-owned real directories and files without group or other write access.
Install the verified executable as `jpao-drill`, the owner's OpenSSH Ed25519
public key as `owner.pub` and a one-line `drill.json` with exactly these fields.

```json
{"repo":"owner/sandbox","repositoryId":123,"uid":1001,"sha256":"replace-with-lowercase-executable-digest"}
```

Run as that dedicated non-root UID in a clean environment. Give it a private
`drill/` directory (0700) under the administrator directory. Stage an
operator-owned UTF-8 text-only export of the exact reviewed revision in
`drill/repo/`. Verify the export independently. Exclude Git metadata, links,
credentials and build products. A clone containing `.git` is refused.
Keep this directory and its identity stable across calls.

All inputs below are operator-owned regular files (0600) directly inside
`drill/`. Sign each JSON file's exact UTF-8 bytes with the owner key off-runner
using `ssh-keygen -Y sign -f KEY -n NAMESPACE FILE.json`. Deliver the resulting
`FILE.json.sig` beside it. Keep private keys and tokens out of chat, logs,
arguments and version control.

| File | Namespace | Required contents |
| --- | --- | --- |
| token | unsigned | Short-lived credential restricted by issuer to this one repository. Optional final LF. |
| permit.json | jpao-drill | Exact Phase 4D permit from the checklist, hashing token bytes without LF. |
| supplier.json | jpao-supplier | repo, origin (https://api.github.com), date (today in UTC, YYYY-MM-DD) |
| host.json | jpao-host | repositoryId, repo, branch, sha (full lowercase commit), profile (Foundation, Moderate or Advanced), date, owner, eligibleReviewer (true), workflowProtection, docsPr, readyPr, codeOwnersVerified (true for Advanced). Use nonblank evidence strings and today's UTC date. |
| host.sha256 | unsigned | Independently verified lowercase SHA-256 of the exact host.json bytes. |
| approval.json | jpao-approve | Only after preview. Include plan (preview digest), issued and expires (Unix seconds, at most 900 seconds apart). |

## Run one session at a time

Invoke the absolute executable path followed by the arguments below.

1. `drill preflight` checks local inputs without contacting GitHub.
2. `drill preview` reads GitHub. Compare revision, repository ID, tier, workflow
   run, settings and digests to the reviewed target before signing approval.
3. `drill apply PLAN` repeats checks and reserves one additive ruleset attempt.
   Use the exact preview digest. Never delete receipts or retry a failed apply.
4. `drill read-back` checks effective protection. Confirm a failing PR is
   blocked before recording success. Preserve redacted results only.
5. `drill host-rollback` inspects only. A null candidate means stop. Only the
   owner may manually remove a verified unchanged addition after comparing
   prior rules. Verify remaining protections, revoke access and end the freeze.

Creating `drill/STOP` blocks subsequent requests. It cannot cancel an in-flight
request or undo a change. Revoke the token immediately in an emergency.
Keep the private vault intact. An expired permit requires new authorization
even for inspection. Never bypass STOP to recover automatically.

Exit 0 means the requested check completed. Inspect the result before acting.
Exit 2 means refusal. Exit 3 means uncertain outcome or output failure.
After any interrupted apply, inspect GitHub independently. `attemptReserved`
describes reservation in this invocation and cannot prove delivery.
Observed or unconfirmed results never authorize removal. Release stays blocked.
