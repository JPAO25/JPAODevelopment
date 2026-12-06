# Playbook changelog

One section per playbook version. Each says what changed and what a project must do after `playbook-drift.mjs --apply`. How versions work: `process/playbook-versions.md`.

## Unreleased

## v1.2.0

Released when the owner runs Release after this version merges.

Closing out decisions, and reviewing pull requests blind:
- **Implemented is not Verified.** ADR statuses gain Implemented (merged and tested) and Verified (its check by hand against the real outside system passed). Tests use stand-ins; the smoke and health checks cover the site; the new check by hand covers what neither reaches.
- **New skill: close-out.** After a decision's pull request merges: the definition of done, a checklist for the check by hand, the delivery record, and a report of what is and isn't proven.
- **The delivery record** (`docs/adr/delivery-record.md`): one row per ADR with its PRs, tests, check by hand and status, plus known limits, follow-ups and open questions. **The hand-check list** (`docs/adr/verify-by-hand.md`): one Do/Expect checklist per decision. New projects get both; templates for both are in `docs/templates/`.
- **independent-review** gains a **diff-only mode**: before a PR that changes behaviour, security, data, a migration or a workflow is marked ready, a separate session reviews only its diff and attacks security changes. The PR template has a **Diff-only review** section. Design reviews can run in rounds, with an ID on every finding.
- **The ADR template**: a "How the parts interact" diagram opens the Decision, the owner's decisions are a D-numbered table answered before building, the plan's last phase is the check by hand, and a dated **Implementation notes** section closes each build step with its review and known limits.
- **Pull requests are never stacked**, and a large decision is built in numbered steps, each from the newest `main`.
- **Standards:** an import-boundary guard for projects with layers (`validation.md`), the check contract on other stacks with a Python example (`tech-stack.md`), and scope-gated expensive CI jobs (`process/sop-ci-and-cost.md`).

**After upgrading:**
- `--apply` updates `AGENTS.md`, the PR template and the ADR template, and adds `docs/templates/delivery-record.md` and `docs/templates/verify-checklist.md`. If you edited `AGENTS.md` outside `## This project`, merge the new "Decisions, reviews and close-out" section by hand.
- Nothing else is required. The delivery record and the hand-check list are new seed files, so `--apply` doesn't add them: the **close-out** skill creates them from the templates, and lists them in `docs/README.md`, the first time you close out an ADR. To start one now, copy the two templates into `docs/adr/` and add both to `docs/README.md` (the docs guard requires it).
- Existing ADRs keep their statuses. At the next sweep, an Accepted ADR that is built but unproven can be moved to Implemented.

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
