# Working in this repository

This repository is the playbook itself, versioned as one family:
- `core/`: the universal standards, naming no tool, vendor or AI platform;
- `skills/`: twenty-one skills, each a tool-free `SKILL.md` plus its contract, `skill.json`, and `register.json`, which records why each exists and when it was last reviewed;
- `evals/`: cases that show whether a skill triggers and helps, run by the **skill-review** skill, never by the check;
- `workflows/`: end-to-end workflows that chain skills by ID, each checked against its schema;
- `adapters/`: how the core is carried out on one stack (`stack/`), CI system (`ci/`) or AI platform (`ai/`);
- `index.json` (the Level 0 index) and `schemas/` (JSON Schemas for every contract);
- `engine/` (the Rust Playbook Engine, the project checker it installs, and `tests/reference.json`, the results it's held to) and `terminal/` (the Go `jpao` program that embeds it). See ADR-0006 and ADR-0007.

Read `core/process/playbook-versions.md` before changing anything. It holds the rules for versions, sync and seed files, and upgrades.

## Rules

1. **One version for the family.** `skills/project-playbook/VERSION`, `skills/new-project/VERSION` and every `adapters/stack/*/VERSION` are always equal. `scripts/selftest.sh` fails otherwise.
   - **major**: projects must change something by hand;
   - **minor**: new templates, guards, runbooks or skills;
   - **patch**: wording.
2. **Work pull requests don't change the version.** Each one adds its lines under `## Unreleased` in `skills/project-playbook/CHANGELOG.md`: what changed, and **what each project must do after `playbook-drift.mjs --apply`**. Related or stacked work is released together, once, by a release pull request ("Releasing a playbook version" below). Only that pull request bumps `VERSION` and turns `## Unreleased` into `## vX.Y.Z`.
3. **Adding or removing a template** means updating its stack adapter's `files.json`:
   - `sync` for files the playbook owns and upgrades (guards, workflows, runbooks, `AGENTS.md`);
   - `seed` for copy-once files the project owns.
4. **Project-independent.** No project names, owner handles, incident dates or secrets in any skill, in `core/` or in `adapters/`. Lessons are written as "on a past project". The README's "Projects that inspired the playbook" is the one place projects are named.
5. **Tool-free core.** `core/` and every `SKILL.md` name no tool, vendor or AI platform; `scripts/validate.py` fails if they do. A step that needs a particular tool goes in an adapter, and the skill's `skill.json` lists that adapter.
6. **Contracts stay true, and changed skills are reviewed.** A changed skill gets a **skill-review**, and its row in `skills/register.json` is updated (`python3 scripts/skill_register.py --help`): the check fails until it is. A changed skill updates its `skill.json`; a changed purpose is copied to `index.json`; a new standard is listed in `index.json`. `scripts/validate.py` checks all three.
7. **Each skill stands alone.** A skill refers to another one by its name (for example "the **apply-migration** skill"), never by a path into its folder. `scripts/package.sh` copies into each `.skill` the core and adapter files its contract names.
8. **Prove it before merging:** `scripts/selftest.sh` must pass:
   - it scaffolds a fresh project from each stack adapter and runs all its checks;
   - it checks links and paths across the repository;
   - it validates every contract and the tool-free rule;
   - it checks that the versions match.

   The release pull request also upgrades a project scaffolded from the last released version and runs its checks.
9. **Work on a branch and open a pull request against `main`.** Commits by an agent use the author `Claude <noreply@anthropic.com>`. Prefer separate pull requests that each target `main` over stacked ones. If one must build on another, change its base to `main` as soon as the first merges, before merging it: a pull request merged into another branch never reaches `main`.
10. **Spend Actions runs carefully:**
   - run `./scripts/selftest.sh` (or `--quick` for docs) before pushing;
   - open pull requests as drafts and mark them ready when done (on a draft, Check stops after its first step);
   - push your commits together.

   Check runs only on pull requests. It does the full scaffold only when `scripts/check-scope.sh` says the change can affect a scaffolded project. Don't add workflows or schedules without a reason written in the PR.

## Releasing a playbook version

Release when a body of related work is done, not after every pull request. A release is worth cutting when projects should pick the work up, and always before anything else lands on top of a change that asks projects to do something by hand.

**The release pull request** (one, small, after the work has merged):
1. Pick the bump from the biggest change under `## Unreleased`: **major** if any item asks projects to change something by hand, **minor** for new templates, guards, runbooks or skills, **patch** for wording.
2. Bump every `VERSION` file, and the `version` in every `skills/*/skill.json`, `profiles/*.json`, `workflows/*.json` and `index.json`, to the same number. Then record the engine's results again, since they hold the version (`engine/README.md`, "At a release").
3. Turn `## Unreleased` into `## vX.Y.Z` with one opening line, merge its "After upgrading" items into one list in the order a project should do them, and leave an empty `## Unreleased` above it.
4. Run `./scripts/selftest.sh`, then upgrade a project scaffolded from the last released version (`--apply`, set or excuse each opt-in its check names, then the check passes) and say so in the pull request.
5. Before a major release, every skill has been reviewed; before any release, no row in `skills/register.json` is past its date (the check lists them).

**After it merges,** the owner runs **Actions → Release → Run workflow** from `main`, typing `release`. It self-tests, tags `vX.Y.Z`, and publishes a GitHub Release with the `.skill` files and the `CHANGELOG.md` section as notes. Re-add the changed skills in Claude from that release (or build them locally with `scripts/package.sh`).
