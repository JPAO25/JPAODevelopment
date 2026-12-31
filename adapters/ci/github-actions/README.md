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

## The review record

With `prRecord` on, `.github/workflows/pr-record.yml` shows how each pull request was reviewed, against what it changes. It needs no secret and never blocks a merge. It isn't in the project until the key is set.

| The summary's first line | Means |
|---|---|
| No review needed | Only ordinary docs changed |
| Review recorded | The text names a requirement, decision or risk, the reviewed commit and enough reviewers, and a reason for each removed test |
| Review missing | Something of that isn't there; the summary says what to add. It also shows as a warning on the pull request |
| Review owed | An urgent fix: an exact revert of a merge or squash that `main` shows with its number, or one that names its incident. The review is due within five working days of the merge |
| The owner's approval is the review | Dependabot's own update, and nothing else |
| Not checked | It couldn't read what it needs. That isn't a pass: run it again, or look yourself |

- **One line, one reviewer.** `Reviewer 1:` counts as one person, whatever it says after the name. A line that says the review isn't done yet counts as nobody. The words it knows for that aren't complete, so read the line.
- **It shows a claim, not proof.** The pull request's text is the author's. It says so when the author's account is the owner's.
- **Which paths need two reviewers** is in `config/pr-record.json`, plus the control files, package files, what CI runs and agents' instructions. A test of the project's own isn't one of them. The rules and the script come from `main`. The workflow file is the pull request's own copy, as with any workflow, so the summary says when it changes: read that change yourself.
- **With a merge conflict there's no run**, because GitHub starts none until it's resolved.
- **Don't add "Pull request record" to the required checks.** A broken run would then hold up an urgent fix.
