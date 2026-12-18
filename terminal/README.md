# JPAO terminal installer

Build from a reviewed checkout outside your target. Use Go 1.24.6 or newer and Python 3.11+ on Linux or macOS. The executable embeds the portable installer. Keep Python and the system OpenSSH tools on the trusted runner. Use a trusted PATH and a private temporary directory outside the target.

From this directory, regenerate the bundle whenever the portable installer changes.

```sh
go generate .
go test ./...
go build -o jpao .
./jpao init /path/to/project
```

Put the built executable in a trusted directory on PATH to run `jpao init` from a project. The checkout's existing `./jpao` remains the automation CLI.

Use **d** to describe the project, **Enter** to recommend, the arrow keys to select a tier and **g** to toggle a local GitHub Actions file. Enter opens the review. Scroll with arrows or Page Down. Escape rescans and **q** exits. No host settings change. The wizard only handles first installs.

## Installing (Individual, the default)

On a computer without a provisioned owner key, review shows **i Install**,
**v Review files** and **Esc Cancel**. Pressing **i** installs the exact plan
you're looking at. The engine stores a private recovery receipt under
`~/.jpao/receipts/` and the installer prints the undo command when it exits.
No keys, signing computer or administrator are involved.

## Guided owner approval (Managed, optional)

Everything below applies only when an administrator provisioned an owner key
(see [ADR-0007](../docs/adr/0007-owner-onboarding.md)). The Terminal Installer
then handles private storage, the decision document, signature transfer format
and expiry. The owner reviews and signs each local install. The production
Playbook Engine verifies the signature and the exact plan before writing.

### One-time setup

Use the [trusted runner and separate signing machine](../BOOTSTRAP.md).
Keep AI Agents on the preview side. On the signing machine only, run
`jpao owner setup` to create a dedicated Ed25519 key under `~/.jpao-owner`.
Choose a strong passphrase. Skip setup if you have an existing owner key.
An administrator registers only the public key on the isolated runner and
compares its fingerprint with the owner. The fixed location is
`/private/etc/jpao/owner.pub` on macOS or `/etc/jpao/owner.pub` on Linux.
The installer never requests administrator passwords or installs trust anchors.

### If owner verification is missing

Press **a** in review. Use the arrows and **Enter** to choose a new key,
an existing key or registration instructions. Already created a key? Choose
**Use an existing owner key**. Keep its private half on the signing computer.
Press **r** on the installation computer after registration. The installer
checks again, prepares private storage and shows a fresh plan. **Esc** backs
out without losing the selected tier. No registration screen asks for a
password, token or private key.

The [operating models](../docs/adr/0007-owner-onboarding.md) are independent
of the selected tier. Individual is the default and installs after your
confirmation. Managed adds independent signing on a separate computer.

### Each installation

1. On the runner, start `jpao init /path/to/project`. Choose a tier and review.
   Press **a** to create a fresh private directory under the runner user's
   home, outside the project. The new plan ID binds its recovery path.
2. Review the target, tier, permissions, hashes and **v** for generated files.
   Baseline copies and installation metadata are listed by digest. The private
   review.json also contains the engine preview. Scroll to the final plan ID.
3. On the signing machine, run `jpao owner sign` or
   `jpao owner sign /absolute/path/to/existing/owner`. Enter only the ID
   independently reviewed in the trusted local init screen. A digest alone
   cannot identify the operation. Never sign IDs supplied by agents or messages.
   Compare the ID and type **SIGN**. OpenSSH handles the key passphrase.
4. Transfer the resulting single line privately to the runner within 10 minutes.
   Avoid chat, shared clipboards, shell history and terminal recording.
   Press **a**, paste the approval, then **Enter** to check its format and timing.
   Press **i** to verify the signature and install. No approval is automatic.
5. Keep the printed private directory, including receipt.json and its audit,
   for recovery. Never commit it. If you cancel, change plans or the approval
   expires, start a fresh review. After an interrupted install inspect the
   original receipt before attempting recovery.

## Explicit paths for separately signed plans

Follow [owner approval and runner setup](../BOOTSTRAP.md). For example, run the following on the trusted runner with a new private receipt path. The decision file can arrive during review.

```sh
./jpao init /path/to/project --description "Service with user accounts" \
  --receipt /private/recovery.json --authorization /private/decision.json
```

Review the full file contents independently using the checkout CLI with the same target, description, tier, CI selection and receipt plus `--dry-run --show-files`. Confirm the exact plan ID before signing. Transfer the decision and detached signature to the runner. Scroll to the end and press **i** to apply. The engine rechecks the plan and signature, writes the receipt and verifies the installation. Keep the receipt for recovery. Release and host approvals remain separate. Use the checkout CLI for status, recovery and upgrades.
