# Playbook Engine migration

[ADR-0006](../docs/adr/0006-rust-engine.md) · [Acceptance criteria](../docs/requirements/REQ-006-rust-engine.md) · [Security review](../docs/research/2026-12-17-adr-0006-review/security.md)

The Phase 2B development binary discovers repositories and recommends a tier offline. The production CLI and AI Agent continue to use Python. This executable does not generate installation plans, approve changes, run project code or contact GitHub.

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

The comparison suite requires Python 3.11+ and the debug build. Eleven synthetic trees retain frozen digests for the full Python reference field list in REQ-006. Rust independently inspects each tree. The suite compares components, current profile, six assessment fields, limits, sensitive findings, entry counts and bytes read. Other fixtures cover malformed inputs and filesystem hazards. Review changes to the pinned policy, discovery configuration and reference digests before accepting them.
