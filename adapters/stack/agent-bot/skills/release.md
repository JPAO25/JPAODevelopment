# Agent or bot: the release steps

A bot has nothing to deploy: a run uses the code on `main`. A **release** is a version tag on a commit that has run cleanly on staging, so a rollback has a known-good point.

1. Run on staging from `main` (Actions → Run, `staging`) and read its `run.ok` line and item count.
2. Tag the commit `vX.Y.Z` and move the Unreleased changelog lines under it.
3. Run on production and read its output.

**Rolling back:** set `KILL_SWITCH` to `on` first if the bot is doing harm, then revert to the last good tag in a pull request, run on staging, then production, then switch it back `off`.
