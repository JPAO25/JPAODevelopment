# Playbook versions and drift

The playbook is a family of skills with **one version number**, `major.minor.patch`, recorded in `VERSION` in both project-playbook and new-project. Each project records the version it follows in `.playbook.json` and in its `AGENTS.md`. `tests/playbook.test.mjs` fails if the two disagree.

## What a project holds

| File | What it is |
|---|---|
| `.playbook.json` | The version, the values the templates were filled in with (name, domain, owner, bot…, never secrets), and for every copied file its **mode** and **base** hash |
| `.playbook/base/` | A copy of each playbook-owned file as the project adopted it, so an upgrade can merge three ways |
| `scripts/playbook-drift.mjs` | Reports drift, applies upgrades, merges conflicts, records accepted merges |

**Modes** (set per file in new-project's `files.json`):
- **sync**: owned by the playbook. Covers the guard tests, the shared scripts (changelog, fingerprint, release check, safety, drift), the workflows, the PR template, Dependabot, the repo runbooks, the doc templates, `AGENTS.md` and `CLAUDE.md`. Drift is reported and upgrades are offered.
- **seed**: copied once, then the project's own. Covers `src/`, `build.mjs`, config, `wrangler.jsonc`, `package.json`, the first migration, ADR-0001 (an ADR is historical), the risk register, the docs index and architecture pages, `playbook.config.mjs`, and the health and smoke scripts. Never reported.

## Upgrading a project (part of every consistency sweep)

```sh
node scripts/playbook-drift.mjs --playbook <new-project skill dir>            # report
node scripts/playbook-drift.mjs --playbook <dir> --apply                      # safe upgrades, new files, clean merges
node scripts/playbook-drift.mjs --playbook <dir> --merge <path>               # conflict → file with markers
node scripts/playbook-drift.mjs --playbook <dir> --accept <path>              # after resolving it
npm run check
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

The repo moves to the new version once nothing is left pending. Until then, `.playbook.json` says `pending`, and `AGENTS.md` and the record disagree, so the check fails and the half-done upgrade can't be missed. Then read the playbook `CHANGELOG.md` section for anything to do by hand (for example, add a new runbook to `docs/README.md`), run `npm run check`, and open one PR: "Playbook vX.Y.Z".

A repo made before v1.0.0, or by hand, has no `.playbook.json`. Bring it in by scaffolding a scratch project with the same values and copying across its `.playbook.json` and `.playbook/`. Every file that differs then shows as "edited", which is the honest starting point.

## Changing the playbook (for whoever maintains it)

1. Change the standards here, or the templates in new-project. A new or removed file goes in new-project's `files.json`.
2. Bump `VERSION` in **both** skills: **major** when projects must change something by hand, **minor** for new templates, guards or runbooks, **patch** for wording.
3. Add a section to `CHANGELOG.md`: what changed, and **what each project must do after `--apply`**.
4. Prove it: scaffold a fresh project (`npm run check` passes), and upgrade a project from the previous version (`--apply`, then `npm run check`).
5. Repackage the changed skills and save them.
