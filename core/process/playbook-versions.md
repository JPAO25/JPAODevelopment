# Playbook versions and drift

The playbook is a family of skills with **one version number**, `major.minor.patch`, recorded in `VERSION` in project-playbook, new-project and each stack adapter. Each project records the version it follows in `.playbook.json` and in its `AGENTS.md`. `tests/playbook.test.mjs` fails if the two disagree.

## What a project holds

| File | What it is |
|---|---|
| `.playbook.json` | The version, the **profile** and **adapters** (stack, CI, AI) the project uses, its **exceptions** to playbook rules (`process/adoption-profiles.md`), the values the templates were filled in with (name, domain, owner, bot…, never secrets), and for every copied file its **mode** and **base** hash. Its shape is `schemas/project.schema.json` |
| `.playbook/base/` | A copy of each playbook-owned file as the project adopted it, so an upgrade can merge three ways |
| `scripts/playbook-drift.mjs` | Reports drift, applies upgrades, merges conflicts, records accepted merges |

**The agent's settings come from the AI adapter.** An AI adapter can have its own `files.json`. Those files limit what an agent runs and reads, and are filled in with the stack's deploy commands and check hosts. They arrive with the scaffold, or on an upgrade once the project sets `agentLimits`; a file listed under `optInFiles` waits for its key. A settings file the project already has is kept, and the check says what to add to it. If the upgrade can't write one of them, because an agent isn't allowed to change its own limits, it names the file and the owner writes it. *Enforced by* `guard:agent-limits`.

**Modes** (set per file in the stack adapter's `files.json`; an entry with `profiles` goes only to projects on those profiles, and a template can keep a block for some profiles between `{{#PROFILE …}}` and `{{/PROFILE}}` lines):
- **sync**: owned by the playbook. Covers the guard tests, the shared scripts (changelog, fingerprint, release check, safety, drift), the workflows, the PR template, the dependency-update config, the repo runbooks, the doc templates, `AGENTS.md` and the AI adapter's pointer file. Drift is reported and upgrades are offered.
- **seed**: copied once, then the project's own. Covers `src/`, `build.mjs`, config, the hosting and package files, the first migration, ADR-0001 (an ADR is historical), the risk register, the docs index and architecture pages, `playbook.config.mjs`, and the health and smoke scripts. Never reported.

## Opt-ins and control files

**Every project sets every opt-in its stack requires.** An opt-in is a key in `.playbook.json`'s `optIns` that turns a guard on once the project has what the guard checks. A new scaffold sets them all. From v4.0.0, a required key that isn't set fails the check, which names the key and how to set it. **Not ready for one yet?** Record an exception for `optIns.<key>` with an owner, a reason and an expiry within 90 days; the guard stays off while it's live. A project just adopted starts with an exception for each. **Opt-ins only go up:** removing a key that was on or turning one off fails against the pull request's base without such an exception; raising a cutoff, or removing `optIns` or the record itself, always fails. An unknown or misspelled key fails.

**A new guard arrives off**, whatever release adds it, unless a major release requires its key at once and its changelog says so. The guard fails nothing until the project sets the key (it says it's off, or only warns), so taking a release never needs an edit by hand. The next major release requires it, and its changelog lists the setup as a step. The stack's guard script tells the keys required now (`REQUIRED`) from the rest. The status report lists what a project still has off.
- **A key may need another one**, whose guard it builds on. Set without it, the check fails and names the missing one.
- **A retired key** stays accepted, does nothing and may be removed, until the next major release drops it.
- **A control file that came with a new guard** only warns when the code-owners file has no line for it, until that guard's key is set.

What a seed file would need ships in a sync file it already runs. *Enforced by* `guard:opt-in`.

**Control files** are what an agent must not change without the owner: the guards and tests, the workflows, the project record and guard settings, the package registry settings, the agent's own limits and connections, the records a gate reads (the risk register, migrations), and the check script. Each stack adapter lists them; the project's code-owners file names the owner for each one on every profile, and the required job runs the guards no stack may drop by name, so a project's own check script can't leave them out. *Enforced by* `guard:control-files`, `guard:workflows`.

## Upgrading a project (part of every consistency sweep)

```sh
node scripts/playbook-drift.mjs --playbook <checkout>/adapters/stack/<stack>   # report
node scripts/playbook-drift.mjs --playbook <dir> --apply                      # safe upgrades, new files, clean merges
node scripts/playbook-drift.mjs --playbook <dir> --merge <path>               # conflict → file with markers
node scripts/playbook-drift.mjs --playbook <dir> --accept <path>              # after resolving it
node scripts/playbook-drift.mjs --playbook <dir> --seed <path>                # start an optional file from its template
<the check>                                                                     # e.g. npm run check
```

| Status | Means | Do |
|---|---|---|
| current | Same as the playbook | Nothing |
| edited | The project changed it; the playbook didn't | Nothing (kept) |
| upgrade | The playbook changed it; the project didn't | `--apply` |
| new | A file the new version adds | `--apply` |
| merges cleanly | Both changed it, on different lines | `--apply` (three-way merge) |
| conflict | Both changed the same lines | `--merge`, resolve, `--accept` |
| missing | Deleted in the project | `--apply` restores it, or remove its entry on purpose |

The repo moves to the new version once nothing is left pending. Until then, `.playbook.json` says `pending`, and `AGENTS.md` and the record disagree, so the check fails and the half-done upgrade can't be missed. Then read the playbook `CHANGELOG.md` section for anything to do by hand (for example, add a new runbook to `docs/README.md`), run the check, and open one PR: "Playbook vX.Y.Z".

**From v1 to v2.** In v2 the `--playbook` folder is the stack adapter (`adapters/stack/<stack>` in a checkout of the playbook), not the new-project skill. Run `--apply` **twice**: the first run, with the project's v1 drift script, takes the new files, including the v2 drift script; the second run, with that new script, records the project's profile and adapters in `.playbook.json`. Until the second run, the playbook test fails and names the command.

A repo made before v1.0.0, by hand, or elsewhere has no `.playbook.json`. Bring it in with the existing-project-onboarding workflow: assess it first (the **assess-codebase** skill), then run the stack adapter's scaffold with `--adopt` on the repository. It never overwrites a file: missing playbook files are written, existing ones are recorded as the project's own (drift shows them as "edited", the honest starting point), and optional seed files are left for `--apply` to offer. Every opt-in guard starts excused for 90 days, so the project takes them on one by one. Each check that then fails is fixed, or recorded as an exception with an owner and an expiry.

## Changing the playbook (for whoever maintains it)

1. Change the standards in `core/`, the contracts in `skills/*/skill.json`, or the templates in a stack adapter. A new or removed template goes in that adapter's `files.json`.
2. Add lines under `## Unreleased` in `CHANGELOG.md`: what changed, and **what each project must do after `--apply`**. Don't change the version in a work pull request.
3. Prove it: scaffold a fresh project from each stack adapter (the check passes).
4. **Release related work together**, once it's all merged, with one release pull request: bump every `VERSION` file (project-playbook, new-project, each stack adapter) and every contract's `version`, by the biggest change in the batch (**major** when projects must change something by hand, **minor** for new templates, guards or runbooks, **patch** for wording); turn `## Unreleased` into `## vX.Y.Z`; and upgrade a project from the last released version (`--apply`, set or excuse each opt-in the check names, then the check passes).
5. After it merges, run the Release, and re-add the changed skills.

**Rolling back a playbook release.** Revert the "Playbook vX.Y.Z" pull request and the work it released, release the revert as a new patch version, and re-add the previous release's skill files. A project that already upgraded runs `--apply` again to come back. What a project applied to its database stays: the previous version's release check reads only the fields both versions write.

**Rolling back one project's upgrade.** The older guard refuses keys it doesn't know, and a key that was on can't simply go:
1. On a branch, revert the pull requests that upgraded the project and set the new keys, newest first. That also removes the files that came with a key, such as the agent's settings and the review record's workflow. If one is still there, delete it.
2. In `.playbook.json`, keep in `optIns` every key the older version knows that is on in the main branch now. Leave out the ones it doesn't know.
3. For each key left out, add an exception: `rule` `optIns.<key>`, an owner, the reason "rolled back to vX.Y.Z", and an expiry within 90 days.
4. Regenerate the bill of materials and run the check.
5. Once that is merged, remove those exceptions in the next pull request. They're needed only while the main branch still has the keys, and an expired one fails the check.

Fewer, larger releases cost less to run and to adopt, but each carries more change at once. Release before stacking more work on a change that asks projects to do something by hand, so each such step has its own version and changelog section.
