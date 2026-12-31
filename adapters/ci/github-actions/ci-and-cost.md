# GitHub Actions: CI workflows, and keeping their cost down

How this adapter carries out the playbook's CI standard (`core/process/ci-standard.md`) on GitHub Actions.

## Workflow rules (security, enforced by `tests/workflows.test.mjs`)

1. **Read-only by default:** `permissions: contents: read` at the top. Grant writes **per job**, only where needed, and never to `pull_request` runs.
2. **Pin every action to a full commit SHA**, with the version in a comment: `uses: actions/checkout@<40-hex> # v7.0.1`. Dependabot (`.github/dependabot.yml`) proposes updates weekly, grouped.
3. **Pushing goes through the bot.** A GitHub App token (`actions/create-github-app-token`) in a job that uses the `publish` environment, which only `main` may use.
4. **Never give a PR job, or a workflow run by a push to another branch, a token that can push or a secret.** A push runs the *pushed commit's* workflow files. Data branches get a signal-only workflow (no permissions, no checkout), and the real gate runs through `workflow_run`, which always uses `main`'s copy.
5. **Environments hold secrets, not deployments.** Every job that uses one sets `environment: { name: X, deployment: false }`. The hosting platform does the deploying.
6. **A job that needs secrets is a job of its own workflow, in its environment.** It's never a called (`workflow_call`) workflow, because reusable workflows get no secrets unless they're passed. (A Release once failed exactly this way.)
7. **No repository-level secrets for tokens.** Put each in an environment limited to `main`.
8. **User input never goes straight into `run:`.** Pass it through `env:`, then quote it.
9. **Guards print a reason.** `[ "$ACTOR" = "$OWNER" ] || { echo "Only $OWNER may release (started by $ACTOR)."; exit 1; }`

## The standard workflows

| Workflow | Trigger | Job outline | Template |
|---|---|---|---|
| **Check** | PR (opened, synchronize, reopened, ready_for_review), push to `main` (not the bot's), manual | `check`: validate data, `node --test --test-timeout`, `build --check`, then the guards no check script can drop, by name, the dependency age, the code scan (before the project's own check, whose code could change what is scanned), and on a pull request the comparison of the rulesets with `config/platform.json`. `publish` (main only, bot): rebuild the built file and commit it if stale | `.github/workflows/ci.yml` |
| **Release** | Manual only, with inputs `confirm`, `commit`, `bump`, `rollback` | `pick` (no secrets): guards, pick the commit, find an earlier smoke pass, the risk-register gate (with `rollback`, a commit released before may pass an open High). `smoke` (staging env): test it if not yet passed. `release` (publish env): DB fingerprints match section by section, production's migration ledger fits the commit, no dated check overdue, push `production`, tag, changelog | `.github/workflows/release.yml` |
| **Smoke test** | Push to `production`; manual for staging | Wait until the site serves *this commit's* build revision, then Playwright: main pages, data, a detail page, 404, robots, a save/remove round trip | `.github/workflows/smoke.yml` |
| **Health** | Hourly, started by the database clock or by GitHub; manual | `health()` with a token, plus the live addresses answering with the real page, then the dated checks and the last dump's age. Every step has a time limit below the job's. Opens, updates and closes one `health` issue. Then the rulesets and the settings checked by hand, in a `platform-settings` issue of their own, so they never hide an outage | `.github/workflows/health.yml` |
| **Dump** | Nightly (GitHub's schedule: a late or skipped night shows up as a stale dump in Health); manual. Runs only when `DUMP_BUCKET` is set | On a full runner: dump, encrypt on the runner, upload, confirm the size, then record the time. A failure opens or comments on one `backup` issue | `.github/workflows/dump.yml` |
| **Data gate** | `workflow_run` after the data-branch signal | Validate, assign ids, rebuild, test, publish data to `main` and `production` | (project-specific) |

## Saving Actions minutes (private repo)

Measured on a real project, the minutes went on checking PRs (about 65%) and smoke-testing every merge (about 22%), not on the scheduled data pipeline (about 6%). These rules cut usage by about two-thirds:

- **Run `npm run check` yourself before every push.** CI is the backstop.
- **Docs-only changes run only the guards that read the docs.** `scripts/check-scope.sh`, taken from the pull request's base, sends Markdown, `docs/`, `LICENSE` and template-only changes to the tests named in Check's docs-only step; `guard:workflows` fails if a playbook test that reads the docs isn't named there. Everything else runs `npm run check`. Narrow the steps inside the job, **never** with a `paths` filter on the workflow: a required check that never reports blocks the pull request (`tests/workflows.test.mjs` enforces this).
- **Expensive platform jobs run only when their code changes.** A project with Docker, macOS or browser jobs gives the first job a scope step whose outputs say which jobs the diff can affect, and each expensive job has `if:` on that output (a job skipped by `if:` still counts as passed, so never make one of these the required check). Put the rules in a comment table at the top of the workflow. These jobs also skip drafts, and run everything on a manual start or when dependencies or the workflow change.
- **Open PRs as drafts.** On a draft, Check stops after its first step, about a billed minute, and `concurrency` with `cancel-in-progress` on PRs drops the older run.
- **Never put the draft flag in the required job's `if:`.** GitHub counts a skipped required check as passed, and a run started by a draft-time event can cancel the ready run and leave only "skipped". The first step asks the API for the pull request's `draft` state now (`github.event.pull_request.draft` is the state when the event was sent), and every later step waits on `steps.draft.outputs.draft != 'true'`. The job needs `contents: read` and `pull-requests: read`. If the call fails, or the run was started by "Ready for review", the tests run. Give the job no `needs:` either: when the other job fails, this one is skipped. A draft's run ends green without testing, so turn auto-merge on only after the ready run has started.
- **Check once per change:** run it on PRs and on pushes to `main`, but not on branch pushes, and not on the bot's own pushes (they build on a commit that already passed).
- **Smoke-test staging at Release, not after every merge.**
- **Choose the runner on purpose.** Short jobs (no browser, under 15 minutes) use `runs-on: ubuntu-slim` plus `timeout-minutes`. Only Playwright, the nightly Dump and other heavy jobs use a full runner (`ubuntu-slim` stops every job at 15 minutes).
- **Don't add schedules to GitHub.** Its cron drifts by hours or skips runs. Have the database's `pg_cron` dispatch workflows (the "workflow clock") instead. The nightly Dump is the exception: it can't depend on the database it backs up, and Health catches a missed night.
- **Don't re-run a failed workflow to see if it passes.** Read the log. The exception is a step that says it couldn't reach something ("couldn't install", "couldn't read the code host's settings"): it checked nothing, so run it again when that is back.
- **Tests must not depend on the runner's speed.** Measure work done (draws, iterations), not wall-clock time, or loosen the clock budget on slim runners.

## Workflows that are hard to turn against the project

`guard:workflows` reads each workflow (`tests/workflow-rules.mjs`; `tests/workflow_rules.py` on Python). Until `optIns.workflowHardening` is on it warns; then it fails. New projects start with it on.

| It finds | Do this |
|---|---|
| "can't be fully read" | Write it as the playbook's workflows are: jobs indented two spaces, plain keys, `\|` for scripts, spaces rather than tabs, each step with a `run` or a `uses`, no anchors or nested `{ }` |
| An expression in `run:`, `shell:` or an action's script, command, args or entrypoint input | Put it in `env:` and use `"$NAME"`; for an action's input, check the value in a step of its own first. These may stay: `github.sha`, `github.repository`, `github.repository_owner`, `github.run_id`, `github.run_number`, `github.run_attempt`, `github.event.number`, `github.event.pull_request.number`, `runner.os`, `runner.arch`, `runner.temp`, `job.status` |
| A checkout that keeps its token | `persist-credentials: false`, unless a step of the same job runs `git push` |
| `id-token: write` | Name the job in `idTokenJobs` (`tests/playbook.config.mjs`) or `ID_TOKEN_JOBS` (`tests/playbook_config.py`), as `"release.yml:publish"` |
| `write-all` | Name each permission |
| A job started by `issues`, `issue_comment`, `discussion`, `workflow_run` and similar, with write access or a secret | Split it: the job an outsider starts only reads. A `workflow_run` job that must write is better started on a schedule or by hand |
| Who started a run decides something, and who re-ran it doesn't | Test `github.triggering_actor` beside `github.actor`, in the same way: a re-run keeps the first person's name in `github.actor`. Leaving out a bot (`github.actor != 'name[bot]'`) is fine; letting one in (`==`) counts |
| `scripts/check-scope.sh` run from the pull request | Run the base's copy, as `ci.yml` does: `git show HEAD^1:scripts/check-scope.sh` |

**What it can't see:** what a script or an action does once it runs, a check on who started a run whose name was first copied to another variable, and a called workflow's own jobs when an outsider starts the caller. The guard is part of the pull request it checks, so a pull request can change it. The owner's review of control files stops that.

## Kept from drifting back

`tests/workflows.test.mjs` keeps these from drifting back: Check is never skipped for a draft, and stops early on one; it skips the bot's own pushes, staging smoke runs only at Release, and short jobs are on slim with a timeout.
