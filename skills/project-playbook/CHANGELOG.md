# Playbook changelog

One section per playbook version. Each says what changed and what a project must do after `playbook-drift.mjs --apply`. How versions work: `process/playbook-versions.md`.

## Unreleased

## v1.0.0

Released Dec 5, 2026.

The first versioned playbook, as a family of skills:
- **project-playbook**: the standards (delivery path, go-aheads, security baseline, design system, validation, docs, CI cost, communication, tech stack) and the non-procedure runbooks (staging, untrusted data pipeline, secrets rotation).
- **new-project**: the scaffold (`new-project.sh`, `scaffold.mjs`, `files.json`, `templates/`).
- **apply-migration**, **release** and **production-incident**: the procedures, each its own skill.
- **consistency-sweep**: now also checks and upgrades playbook drift.
- **independent-review**: unchanged.

New in projects: `.playbook.json`, `.playbook/base/`, `scripts/playbook-drift.mjs`, `tests/playbook.test.mjs`, the version line and the `## This project` section in `AGENTS.md`.

**After upgrading:** nothing (first version). For a repo made before v1.0.0, see `process/playbook-versions.md`, "A repo made before v1.0.0".
