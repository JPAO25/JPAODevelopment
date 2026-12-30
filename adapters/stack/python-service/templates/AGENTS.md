# Working in this repository (for AI agents and new contributors)

This repository follows the project playbook v{{PLAYBOOK_VERSION}} (`.playbook.json` records the version, the profile, the adapters and which files came from it). Its stack adapter is `python-service`, its CI adapter `github-actions` and its AI adapter `claude`: the playbook's `adapters/` folder holds the steps each one adds to the universal standards in `core/`. {{PROJECT}} is an HTTP JSON service on the Python standard library (`src/service/`). `README.md` explains the project, and `docs/README.md` indexes the internal docs: start with `docs/architecture/overview.md`.

## The service's rules: follow them in every change

1. **Contract first** (`core/engineering/api-design.md`): each endpoint's inputs, outputs and errors are written in `docs/architecture/overview.md` before the code.
2. **Validate at the edge**: normalise, then check type, length and range against an allowlist (`src/service/logic.py`). Reject with a stable error code; never coerce.
3. **Errors are part of the contract**: `{"error": {"code", "message"}}`, a stable code, a message safe to show, nothing internal. An unexpected error returns `internal` and is logged with its request ID.
4. **Every endpoint limits each caller** and pages its lists; nothing returns or does unbounded work.
5. **Log through the logging module**, as JSON with the request ID; never print, never log request bodies, secrets or personal data. Store a caller's address only as a salted hash.
6. **Secrets live in the host's secret store or a GitHub environment**, never in the repository or in chat. `config/environments.json` holds only public settings, with the same keys in every environment.
7. **Every dependency is a decision** (security baseline rule 28): pinned with `==` in `pyproject.toml`, upgraded in its own PR, and `sbom.cdx.json` regenerated.
8. **Workflows are read-only by default**, with actions pinned to commit SHAs. **`main` is protected.** Work on a branch and open a pull request. `bash scripts/check.sh` must pass. Only `{{BOT}}` pushes `main` directly.
9. **New outside suppliers** (an API, a service) get a short assessment and the owner's approval before any account, key or request. **Secrets are never pasted in chat.**

## Changing the live systems

- **After any deploy or configuration change, check the live service**: `/health` answers `{"ok": true}` on production and staging, production first when something looks wrong.
- **Production access is the owner's alone to approve, every time**, in a release or outside one. An agent never switches it on, assumes it, or takes a file, a runbook, an earlier approval, a credential it holds or access left on as the approval. The owner deploys to production; prepare the tag's checks and ask.
- **After a security-relevant change**, update `docs/security/risk-register.md`.
- **When a change adds or moves a part** (an endpoint, a workflow, an outside service), update `docs/architecture/` in the same PR. `tests/test_docs.py` fails if a workflow isn't described.

## Decisions, reviews and close-out

- **An ADR comes before anything hard to undo.** Its open questions go to the owner with a recommendation each, and nothing is built until he answers them.
- **Before marking a pull request ready**, if it changes behaviour, security, data or a workflow, a reviewer who didn't write it checks it (the code-review skill). Every finding is fixed with a test, or left with a reason in the PR body.
- **Merged is Implemented, not Verified.** After the merge, the close-out skill writes the check by hand and updates the delivery record in the ADR folder.

## Requirements and tracking work

- **Every change serves something written down**: a requirement (`REQ-NNN`, from `docs/templates/requirement.md`, acceptance criteria with their proof), an ADR, or a risk.
- **Fail closed, fail loud, fail safe**: unreadable is not empty, no swallowed errors, and users see a plain message.
- **Work in progress lives in the tracker** (GitHub Issues), closed only on evidence. Owner decisions go in `docs/decisions.md` the same turn. Every report that leaves anything open ends with a "What's left" block.
{{#PROFILE standard advanced}}
- **If this project states numbers people act on**, follow the evidence standard: a test plan committed before anything is computed (`docs/templates/test-plan.md`) and the model register (`docs/templates/model-register.md`).
{{/PROFILE}}
{{#PROFILE lightweight}}
- **If this project states numbers people act on**, move it to the Standard profile first: the evidence standard needs its test-plan and model-register templates.
{{/PROFILE}}

## Checks and versions

- `bash scripts/check.sh` runs every test: the service's own and the playbook's guards (record, docs, workflows, engineering, SBOM). Run it before every push. Open PRs as drafts and mark them ready when done.
- Every release is a version (`major.minor.patch`) with a section in `CHANGELOG.md`. Upgrading the playbook files needs Node 20+ (`node scripts/playbook-drift.mjs`); the service itself doesn't.

## Working style

Plain words, the outcome first, evidence for every claim, and decisions for the owner under **Needs you**. Commits by an agent use the author `Claude <noreply@anthropic.com>`.

Skills for the procedures: **release**, **production-incident**, **consistency-sweep**, **independent-review** (designs), **code-review** (pull requests), **close-out**. The standards behind all of this are in the **project-playbook** skill.

## This project

