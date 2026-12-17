# Playbook Engine migration

[ADR-0006](../docs/adr/0006-rust-engine.md) · [Acceptance criteria](../docs/requirements/REQ-006-rust-engine.md) · [Security review](../docs/research/2026-12-17-adr-0006-review/security.md)

This development executable implements only risk assessment and tier selection. The CLI and AI Agent still use Python. Never use these partial results as an installation plan, authorization or release decision. The program accepts untrusted observations without inspecting the target. It cannot establish that discovery is complete.

## Try an assessment

From this directory use rustup with the pinned toolchain. Fetching dependencies requires network access on first use.

```sh
cargo fetch --locked
cargo build --frozen
echo '{"schema":1,"policy":1,"description":"offline prototype","declared":[],"observed":["money"],"incomplete":false}' | target/debug/jpao-assess
```

Use `money` as the observed capability for payment processing. Free-text keywords belong in the description.

One JSON object on stdin may occupy up to 65,536 bytes including whitespace. Supply the existing policy facts in declared and observations in observed. The incomplete flag represents inventory limits. Optional current and requested tiers use Foundation, Moderate or Advanced. Unknown facts, versions, fields, invalid tier reductions and malformed requests return exit 2. Success returns exit 0 and preview_only. Non-ASCII descriptions are currently refused because case folding and word boundaries differ between regex implementations. This blocks production parity.

## Verify

```sh
cargo fmt --check
cargo clippy --frozen --all-targets -- -D warnings
cargo test --frozen
python3 -IB tests/parity.py
```

The comparison suite needs Python 3.11+ and the debug binary built above. It freezes the full REQ-006 reference field set as SHA-256 digests over the reference encoder for eleven synthetic trees. The portable sources match the pinned commit recorded in tests/reference.json. Review any changed reference output before refreshing digests. The suite also checks rules.json against the Python rules so policy drift fails CI.

Rust currently compares declared facts, recommended and selected tiers, confidence, reasons and questions. Python supplies observations, inventory limits and the installed tier for fixture comparisons. Existing-project fixtures use generated file bytes in temporary directories without invoking signed apply. File discovery, exact plans, status, authorization, recovery and host behavior are outside this executable. Stage 1 measurements and both platform gates remain open.
