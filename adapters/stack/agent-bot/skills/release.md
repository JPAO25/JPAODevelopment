# Agent or bot: the release steps

A bot has nothing to deploy: a run uses the code on `main`. A **release** is a version tag on a commit that has run cleanly on staging, so a rollback has a known-good point.

1. In a pull request, move the Unreleased changelog lines under `vX.Y.Z`. The owner merges.
2. Run on staging from `main` (Actions → Run, `staging`) and read its `run.ok` line and item count.
3. The owner tags that commit `vX.Y.Z`, runs it on production, and the agent reads its output.

**Rolling back.** With `KILL_SWITCH` on, every run stops before it fetches and still ends green, on staging too, so nothing can be tested until it's off again. Keep production stopped another way while staging runs:
1. If the bot is doing harm, ask the owner to set `KILL_SWITCH` to `on`, and cancel any run in progress.
2. In one pull request, revert to the last good tag **and** set `"enabled": false` for `production` in `config/environments.json`. The owner merges.
3. Set `KILL_SWITCH` back to `off`. Production stays stopped by its config. Run on staging and read its `run.ok` line and item count; `run.stopped` means it tested nothing.
4. In a second pull request, set production's `"enabled": true`. After the merge, the owner runs it on production and the agent reads its output.
