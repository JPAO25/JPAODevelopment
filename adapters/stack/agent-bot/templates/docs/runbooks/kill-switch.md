# Runbook: stop the bot

**When:** the bot is fetching what it shouldn't, too much, or producing bad data. **Why:** anything that acts on its own has a kill switch that works without a deploy (security baseline rule 37).

| Step | Where | Go-ahead |
|---|---|---|
| 1. Set the `KILL_SWITCH` variable to `on` | The repository's Actions variables | Any person on the team, at once. An agent asks the owner first |
| 2. Cancel any run in progress | Actions → Run | The same |
| 3. Set `"enabled": false` for the environment in `config/environments.json` | A pull request | The owner merges |

## Checks after

The next run logs `run.stopped` with the reason, and fetches nothing.

**Worked if:** no run after the switch has a `run.ok` line, and the source owners see no more requests.

## If something fails

| Message | Do |
|---|---|
| A run still fetches | Disable the Run workflow (Actions → Run → Disable workflow), then find why the switch wasn't read |
