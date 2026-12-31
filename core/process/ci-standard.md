# CI: secure workflows and runs as a budget

CI is the backstop for the check, not the first look. These rules hold on any CI system; the CI adapter shows how each one is done on that system and which guard test enforces it.

## Security

1. **Read-only by default.** A workflow starts with no write access. Writes are granted per job, only where needed, and never to runs started by a pull request.
2. **Pin every third-party step to an exact commit or digest**, with the human version beside it, and let a dependency bot propose updates.
3. **Pushing goes through one bot identity**, in a job that only the main branch may use.
4. **A pull request, or a push to any branch other than main, never gets a token that can push or a secret.** A push runs the pushed commit's own workflow files, so anything run from an untrusted branch is untrusted.
5. **Secret stores hold secrets, not deployments.** The hosting platform deploys; CI only proves and publishes.
6. **A job that needs secrets is a job of its own, in its own protected environment.** Shared or called workflows don't inherit secrets on every system; on a past project a Release failed exactly that way.
7. **No repository-wide secrets for tokens.** Each lives in an environment limited to main.
8. **Outside values never go straight into a script.** A title, a branch name or an input reaches it as an environment variable, quoted. Only values nobody outside can choose, such as the commit, may be written in directly.
9. **Guards print a reason**: who may run it, and why this run was refused. A check on who started a run also checks who re-ran it.
10. **A job keeps only what it uses.** It drops the checkout's token unless it pushes. It can prove to another service that it is this project only if the project's guard settings name it. No job gets every permission at once.
11. **A job an outsider can start, by an issue or a comment for example, has no secret and no write access.**
12. **A change can't choose its own checks.** The script that decides which checks run comes from the main branch, not from the change; if it can't, everything runs.
13. **A workflow the guard can't fully read fails.** Rules 8 to 13 only warn until the project's `workflowHardening` opt-in is on.

## The standard workflows

| Workflow | Runs on | What it proves |
|---|---|---|
| **Check** | Each ready pull request, and main | The check passes, exactly as it does locally |
| **Release** | The owner, by hand, from main | Staging passed its smoke test for that commit, the databases match, then production is published, tagged and stamped |
| **Smoke test** | Each production deploy; staging at Release | The site serves this commit's build, and its main pages and one real flow work |
| **Health** | On a clock, and by hand | Live addresses answer with the real page; one open issue tracks a failure |

## Runs are a budget

On a past project, checking pull requests and smoke-testing every merge used about 87% of CI time, and the scheduled data pipeline about 6%. These rules cut usage by about two-thirds:

- **Run the check yourself before every push.** CI is the backstop.
- **Narrow the steps, never the trigger.** Docs-only changes run only the docs guards, chosen by a scope step inside the job. A required check that never reports blocks the pull request.
- **Expensive jobs run only when their code changes**, chosen by the same scope step, and run in full on a manual start or when dependencies or the workflow change.
- **Open pull requests as drafts.** On a draft, Check starts, sees that it's still a draft and stops before the tests; a newer push cancels the older run.
- **Never skip a required check, for a draft or anything else.** Some CI systems count a skipped required check as passed. On a past project, that and runs cancelling each other let two pull requests merge with nothing tested. The job always starts, and its first step reads the pull request's state as it is now, not as it was when the run was triggered. Turn on automatic merging only after the ready run has started.
- **Check once per change:** on pull requests and main, not on branch pushes or the bot's own pushes.
- **Smoke-test staging at Release, not after every merge.**
- **Choose the runner on purpose**: the smallest that fits, with a timeout on every job.
- **Use a dependable clock for schedules.** Some CI schedulers drift by hours or skip runs; let a reliable clock dispatch the workflow instead.
- **Don't re-run a failed workflow to see if it passes.** Read the log. The exception is a step that says it couldn't reach something ("couldn't install", "couldn't read"): it checked nothing, so run it again when that is back.
- **Tests never depend on the runner's speed.** Count work done, not wall-clock time.
