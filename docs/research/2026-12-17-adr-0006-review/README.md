# ADR-0006 design review

> **Historical.** This review covered the signed design and the Python engine, both since replaced (ADR-0006, ADR-0007). Files named below are in git history.

> Historical review of the [original trial proposal](https://github.com/JPAO25/JPAODevelopment/blob/88d64435d58afbe99daf93d96ecad8f2341aa34af639be55357096e5ccc98acb/docs/adr/0006-rust-engine.md). The owner subsequently approved a broader Rust migration. This review covers only the trial.

[Current decision](../../adr/0006-rust-engine.md) · [Acceptance criteria](../../requirements/REQ-006-rust-engine.md)

## Current terminal baseline

The Go wizard in [PR #34 at 4a66f29](https://github.com/JPAO25/JPAODevelopment/tree/4a66f29acadf9902b370a174315ef4e2e09f2a80b3a54c6b5c84b68839f974e9/terminal) ran in a 105 × 23 pseudo-terminal with true color. The capture uses xterm.js to display the program's terminal output. The test directory contained a JavaScript manifest. The description and GitHub Actions option were supplied at launch. No installation was approved.

![The current Go wizard recommends Moderate for a service with accounts, marks Foundation below minimum and allows Advanced.](terminal-34.png)

Any future engine should preserve the selected risk floor and the reason shown to the owner. The screenshot documents existing behavior and provides no evidence of Rust compatibility.

## Independent review

A separate Codex reviewer with a fresh context inspected the draft against the Python implementation and existing requirements. Round one requested changes before trial acceptance. The following summarizes the findings and author responses.

| Priority | Finding | Resolution |
|---|---|---|
| High | Blanket rejection of nested links or large files conflicts with inventory (`scripts/portable/check.py`) and apply (`scripts/portable/project.py`). | §4 and SEC-1 distinguish a hard error, skipped content, an incomplete preview and a blocked installation. |
| Medium | Comparing new targets alone could miss changes to existing profiles and local edits. | AC-2 adds four existing-project cases and an explicit allowlist for reference comparisons. |
| Low | Unreleased entry absent at first inspection. | The [changelog](../../../skills/project-playbook/CHANGELOG.md) records no action for existing projects. |

This is a static design review. Implementation, security tests, performance measurements and owner approval remain outstanding.

## Second review

The same independent reviewer rechecked the revised proposal and cleared all three findings. **Go for the five-day read-only trial, subject to owner authorization.** No production change is approved.

The author also exercised the Python reference at 782e3c9 with temporary fixtures. A nested dangling link produced exit 0 with a reported inventory limit. A linked target root produced exit 2 and refused discovery.
