# JPAO terminal installer

Build from a reviewed checkout outside your target. Use Go 1.24.6 or newer and Python 3.11+ on Linux or macOS. The executable embeds the portable installer.

From this directory, regenerate the bundle whenever the portable installer changes.

```sh
go generate .
go test ./...
go build -o jpao .
./jpao init /path/to/project
```

Put the built executable in a trusted directory on PATH to run `jpao init` from a project. The checkout's `./jpao` remains the automation CLI for status, recovery, upgrades and GitHub protections.

## Installing

1. **Choose.** The installer inspects the project and recommends a tier. Use **d** to describe the project, the arrow keys to pick a tier (never below the recommended minimum) and **g** to include a local GitHub Actions file. **Enter** prepares the exact plan.
2. **Review.** You see the target, tier, every file with its permissions, and where the undo receipt will be kept. Press **v** to read the generated files. Scroll with the arrows or Page Down.
3. **Install.** Press **i** to install that exact plan, or **Esc** to cancel. If the project changed since the plan was prepared, nothing is written and you start again.

When it finishes, the installer prints the undo command. The receipt lives under `~/.jpao/receipts/` (folder 0700, file 0600), outside the project. Keep it for at least 30 days, and never commit it. No signing keys, second computer or administrator are involved ([ADR-0007](../docs/adr/0007-owner-onboarding.md)).

Pass `--receipt /path` to keep the receipt elsewhere: the folder must be private (0700) and outside the project. The wizard handles first installs only; nothing on GitHub changes. For GitHub protections see [BOOTSTRAP](../BOOTSTRAP.md).

## If something goes wrong

The installer stops without retrying. If a receipt exists it shows its path. Preview `./jpao resume /path/to/project --receipt RECEIPT` from the checkout to finish, or `./jpao rollback` with the same receipt to undo, and approve the plan ID it shows.
