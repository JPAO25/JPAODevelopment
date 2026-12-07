# CI adapter: GitHub Actions

How the playbook's CI standard (`core/process/ci-standard.md`) and tracker rules (`core/process/work-tracking.md`) are carried out on GitHub: Actions for CI, GitHub Issues as the tracker, rulesets for "Protect main" and "Protect production", a GitHub App as the bot, and Dependabot for pinned-action updates.

| Path | What it is |
|---|---|
| [`ci-and-cost.md`](ci-and-cost.md) | The workflow security rules as Actions YAML, the standard workflows, and how to save Actions minutes |

The workflow files themselves ship with the stack adapter's templates (`templates/github/workflows/`), because each one runs that stack's check, smoke test and release. `tests/workflows.test.mjs` enforces the rules on every check.

| Playbook term | On GitHub |
|---|---|
| The tracker | GitHub Issues, with the labels in `core/process/work-tracking.md` |
| The bot | A GitHub App `<project>-bot`, its key in the `publish` environment |
| A protected environment | A GitHub environment with deployment branches set to `main` only |
| Start the Release workflow | Actions → Release → Run workflow, from `main` |
| A release page | A GitHub Release |
| The code-owners file | `.github/CODEOWNERS` |
| The dependency bot | Dependabot (`.github/dependabot.yml`): version updates for pinned actions and packages weekly, packages after a 14-day `cooldown` (supply-chain rule 9) |
| The clocked vulnerability scan | Dependabot alerts and security updates, turned on in Settings → Code security; GitHub secret scanning with push protection |
| The SBOM | `sbom.cdx.json` in the repository, checked by `tests/sbom.test.mjs`; GitHub's Insights → Dependency graph → Export SBOM gives a second view to compare |
