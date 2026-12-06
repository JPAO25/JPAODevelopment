# Working in this repository

This repository is the playbook itself, versioned as one family:
- `core/`: the universal standards, naming no tool, vendor or AI platform;
- `skills/`: eighteen skills, each a tool-free `SKILL.md` plus its contract, `skill.json`;
- `workflows/`: end-to-end workflows that chain skills by ID, each checked against its schema;
- `adapters/`: how the core is carried out on one stack (`stack/`), CI system (`ci/`) or AI platform (`ai/`);
- `index.json` (the Level 0 index) and `schemas/` (JSON Schemas for every contract).

Read `core/process/playbook-versions.md` before changing anything. It holds the rules for versions, sync and seed files, and upgrades.

## Rules

1. **One version for the family.** `skills/project-playbook/VERSION`, `skills/new-project/VERSION` and every `adapters/stack/*/VERSION` are always equal. `scripts/selftest.sh` fails otherwise.
   - **major**: projects must change something by hand;
   - **minor**: new templates, guards, runbooks or skills;
   - **patch**: wording.
2. **Every version gets a section** in `skills/project-playbook/CHANGELOG.md`: what changed, and **what each project must do after `playbook-drift.mjs --apply`**. Unreleased work goes under `## Unreleased`.
3. **Adding or removing a template** means updating its stack adapter's `files.json`:
   - `sync` for files the playbook owns and upgrades (guards, workflows, runbooks, `AGENTS.md`);
   - `seed` for copy-once files the project owns.
4. **Project-independent.** No project names, owner handles, incident dates or secrets in any skill, in `core/` or in `adapters/`. Lessons are written as "on a past project". The README's "Projects that inspired the playbook" is the one place projects are named.
5. **Tool-free core.** `core/` and every `SKILL.md` name no tool, vendor or AI platform; `scripts/validate.py` fails if they do. A step that needs a particular tool goes in an adapter, and the skill's `skill.json` lists that adapter.
6. **Contracts stay true.** A changed skill updates its `skill.json`; a changed purpose is copied to `index.json`; a new standard is listed in `index.json`. `scripts/validate.py` checks all three.
7. **Each skill stands alone.** A skill refers to another one by its name (for example "the **apply-migration** skill"), never by a path into its folder. `scripts/package.sh` copies into each `.skill` the core and adapter files its contract names.
8. **Prove it before merging:** `scripts/selftest.sh` must pass:
   - it scaffolds a fresh project from each stack adapter and runs all its checks;
   - it checks links and paths across the repository;
   - it validates every contract and the tool-free rule;
   - it checks that the versions match.

   For a version bump, also upgrade a project scaffolded from the previous version and run its checks.
9. **Work on a branch and open a pull request.** Commits by an agent use the author `Claude <noreply@anthropic.com>`.
10. **Spend Actions runs carefully:**
   - run `./scripts/selftest.sh` (or `--quick` for docs) before pushing;
   - open pull requests as drafts and mark them ready when done (Check skips drafts);
   - push your commits together.

   Check runs only on pull requests. It does the full scaffold only when `scripts/check-scope.sh` says the change can affect a scaffolded project. Don't add workflows or schedules without a reason written in the PR.

## Releasing a playbook version

Merge the PR with the bump. Then the owner runs **Actions → Release → Run workflow** from `main`, typing `release`. It self-tests, tags `vX.Y.Z`, and publishes a GitHub Release with the `.skill` files and the `CHANGELOG.md` section as notes. Re-add the changed skills in Claude from that release (or build them locally with `scripts/package.sh`).
