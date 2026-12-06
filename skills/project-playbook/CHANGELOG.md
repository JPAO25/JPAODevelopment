# Playbook changelog

One section per playbook version. Each says what changed and what a project must do after `playbook-drift.mjs --apply`. How versions work: `process/playbook-versions.md`.

## Unreleased

## v1.1.0

Released Dec 6, 2026.

Check spends less on documentation:
- **Docs-only changes** (Markdown anywhere, `docs/`, `LICENSE`, issue and pull request templates) now run only the docs and playbook guards (`tests/docs.test.mjs`, `tests/playbook.test.mjs`) instead of all of `npm run check`. The new `scripts/check-scope.sh` decides. Every other change, and a Check started by hand, still runs everything. The job always runs, so the required `check` status always reports.
- **New guard** in `tests/workflows.test.mjs`: Check must never use a `paths` filter, because a required status that never reports leaves docs-only pull requests waiting forever.
- The template workflows use `actions/setup-node` v7.2.0.

**After upgrading:**
- Nothing to do by hand if you never edited `.github/workflows/ci.yml`.
- If you did edit it, `--apply` merges three ways. A conflict needs a hand merge: keep your change, and add the scope step plus the two conditional steps.
- Your ruleset needs no change: the job keeps its name, so it still reports `check`.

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
