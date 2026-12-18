# Playbook Engine (Rust)

[ADR-0006](../docs/adr/0006-rust-engine.md) · [REQ-006](../docs/requirements/REQ-006-rust-engine.md) · [ADR-0007](../docs/adr/0007-owner-onboarding.md)

`jpao` inspects a repository, recommends a tier, previews the exact files it would add, installs them after you confirm the plan ID, keeps a private receipt to undo with, reports release readiness and applies GitHub protections. It has the same commands, flags and JSON output as the Python engine it replaces.

## Build

Use rustup on Linux or macOS. The first fetch needs network access.

```sh
cargo fetch --locked
cargo build --frozen --release
target/release/jpao init /path/to/project --github --description "Service with user accounts"
```

## Commands

| Command | What it does |
|---|---|
| `discover`, `recommend`, `reassess` | Inspect and recommend. Never write |
| `init`, `promote`, `upgrade` | Preview the plan; repeat with `--approve ID` to apply it |
| `check`, `status`, `doctor` | Local baseline and release readiness. `--evidence FILE` adds your reviewed evidence record |
| `resume`, `rollback` | Finish or undo an install from its receipt (`--receipt PATH`), then `--approve ID` |
| `host`, `host-rollback` | GitHub protections for `--repo OWNER/NAME` with `GH_TOKEN`; rollback is read-only |

Add `--json` for structured output. Exit 0 means done, 1 means `check` found errors or an apply finished incomplete, 2 means refused or invalid input. Receipts default to `~/.jpao/receipts/`.

## How it's built

| Module | Ports | Does |
|---|---|---|
| `check.rs` | `check.py` | Discovery with directory handles, limits, secret patterns, assessment, the local baseline |
| `policy.rs` | `policy.py` | Release controls and readiness from your evidence record |
| `project.rs` | `project.py` | Templates, the installation record, plans |
| `transaction.rs` | `transaction.py` | Receipts, exclusive writes, resume and rollback |
| `host.rs` | `host.py` | GitHub REST through a small `Api` trait |

Shared data lives beside the code: `rules.json` (risk facts), `discovery.json` (manifests and secret patterns) and `templates.json` (release controls and seed files). JSON written to disk matches Python's `json.dumps(sort_keys=True, indent=2)` byte for byte, so plan IDs and receipts are stable.

## Verify

```sh
cargo fmt --check
cargo clippy --frozen --all-targets -- -D warnings
cargo test --frozen
python3 -IB tests/parity.py
cd ../scripts && JPAO_CLI=$PWD/../engine/target/debug/jpao python3 -B -m unittest test_portable.Portable test_portable.AutomaticReceipt
```

`tests/parity.py` runs every command through both engines on the same projects and requires identical results, apart from the engine identity and the IDs derived from it. It also installs on twin projects and has each engine undo the other's install.
