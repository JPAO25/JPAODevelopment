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

## Apply a signed plan

Follow [owner approval and runner setup](../BOOTSTRAP.md). For example, run the following on the trusted runner with a new private receipt path. The decision file can arrive during review.

```sh
./jpao init /path/to/project --description "Service with user accounts" \
  --receipt /private/recovery.json --authorization /private/decision.json
```

Review the full file contents independently using the checkout CLI with the same target, description, tier, CI selection and receipt plus `--dry-run --show-files`. Confirm the exact plan ID before signing. Transfer the decision and detached signature to the runner. Scroll to the end and press **i** to apply. The engine rechecks the plan and signature, writes the receipt and verifies the installation. Keep the receipt for recovery. Release and host approvals remain separate. Use the checkout CLI for status, recovery and upgrades.
