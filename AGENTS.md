# Working in this repository

This repository is the playbook itself: eight Claude skills in `skills/`, versioned together. Read `skills/project-playbook/process/playbook-versions.md` before changing anything. It holds the rules for versions, sync and seed files, and upgrades.

## Rules

1. **One version for the family.** `skills/project-playbook/VERSION` and `skills/new-project/VERSION` are always equal. `scripts/selftest.sh` fails otherwise.
   - **major**: projects must change something by hand;
   - **minor**: new templates, guards, runbooks or skills;
   - **patch**: wording.
2. **Every version gets a section** in `skills/project-playbook/CHANGELOG.md`: what changed, and **what each project must do after `playbook-drift.mjs --apply`**. Unreleased work goes under `## Unreleased`.
3. **Adding or removing a template** means updating `skills/new-project/files.json`:
   - `sync` for files the playbook owns and upgrades (guards, workflows, runbooks, `AGENTS.md`);
   - `seed` for copy-once files the project owns.
4. **Project-independent.** No project names, owner handles, incident dates or secrets in any skill. Lessons are written as "on a past project".
5. **Each skill stands alone.** A skill refers to another one by its name (for example "the **apply-migration** skill"), never by a path into its folder. The one exception is the sweep pointing at the new-project folder for `--playbook`.
6. **Prove it before merging:** `scripts/selftest.sh` must pass:
   - it scaffolds a fresh project and runs all its checks;
   - it checks links and paths across the skills;
   - it checks that the versions match.

   For a version bump, also upgrade a project scaffolded from the previous version and run its checks.
7. **Work on a branch and open a pull request.** Commits by an agent use the author `Claude <noreply@anthropic.com>`.
8. **Spend Actions runs carefully:**
   - run `./scripts/selftest.sh` (or `--quick` for docs) before pushing;
   - open pull requests as drafts and mark them ready when done (Check skips drafts);
   - push your commits together.

   Check runs only on pull requests. It does the full scaffold only when `scripts/check-scope.sh` says the change can affect a scaffolded project. Don't add workflows or schedules without a reason written in the PR.

## Releasing a playbook version

Merge the PR with the bump. Then the owner runs **Actions → Release → Run workflow** from `main`, typing `release`. It self-tests, tags `vX.Y.Z`, and publishes a GitHub Release with the `.skill` files and the `CHANGELOG.md` section as notes. Re-add the changed skills in Claude from that release (or build them locally with `scripts/package.sh`).
