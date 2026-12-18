# JPAO terminal installer

`jpao` is one program: these installer screens, with the Rust Playbook Engine built in ([ADR-0006](../docs/adr/0006-rust-engine.md)). Most people download it from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest) and verify it ([BOOTSTRAP](../BOOTSTRAP.md)).

`jpao init` at a terminal opens the screens below. Anything else, including `init` with `--json`, `--approve` or other engine options, and every other command (`status`, `rollback`, `host`, …), runs the engine directly with the same arguments. The engine is unpacked once into your private cache folder and checked against its SHA-256 before every run.

## Build it yourself

Use Go 1.24.6 or newer and Rust (rustup) on Linux or macOS, from a reviewed checkout outside your target.

```sh
go generate .          # builds the engine with cargo and embeds it
go test ./...
go build -o jpao .
./jpao init /path/to/project
```

## Installing

1. **Choose.** The installer inspects the project and recommends a tier. Use **d** to describe the project, the arrow keys to pick a tier (never below the recommended minimum) and **g** to include a local GitHub Actions file. **Enter** prepares the exact plan.
2. **Review.** You see the target, tier, every file with its permissions, and where the undo receipt will be kept. Press **v** to read the generated files. Scroll with the arrows or Page Down.
3. **Install.** Press **i** to install that exact plan, or **Esc** to cancel. If the project changed since the plan was prepared, nothing is written and you start again.

When it finishes, the installer prints the undo command. The receipt lives under `~/.jpao/receipts/` (folder 0700, file 0600), outside the project. Keep it for at least 30 days, and never commit it. No signing keys, second computer or administrator are involved ([ADR-0007](../docs/adr/0007-owner-onboarding.md)).

Pass `--receipt /path` to keep the receipt elsewhere: the folder must be private (0700) and outside the project. The wizard handles first installs only; nothing on GitHub changes. For GitHub protections see [BOOTSTRAP](../BOOTSTRAP.md).

## If something goes wrong

The installer stops without retrying. If a receipt exists it shows its path. Preview `jpao resume /path/to/project --receipt RECEIPT` to finish, or `jpao rollback` with the same receipt to undo, and approve the plan ID it shows.
