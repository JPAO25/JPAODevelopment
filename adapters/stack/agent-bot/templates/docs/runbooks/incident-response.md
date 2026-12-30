# Runbook: incident response

**When:** a run failed, the data is wrong, or a source complains. **Why:** a quiet failure costs more than a loud one.

1. **Stop the harm first:** the kill switch (`docs/runbooks/kill-switch.md`), if the bot is still acting. An agent asks the owner first, naming the switch; so does every other production change below.
2. **Read the last run's log**: `run.failed` names the error; `run.ok` gives the item count. An empty or tiny count is a failure.
3. **Smallest undo:** restore the last good `data/items.json` through the data gate, or revert the change that broke it.
4. **Confirm recovery** with a run on staging, then one the owner starts on production, and read its output. The kill switch stops staging too, and a stopped run still ends green: set `"enabled": false` for production in `config/environments.json`, then switch it off to test on staging, and set production back to `true` in a second pull request before its run. `run.stopped` means nothing was tested.
5. **Postmortem the same day** from `docs/templates/postmortem.md`, saved in `docs/security/`, with a guard for each cause.

**Worked if:** the next production run logs `run.ok` with a normal item count, and nothing was fetched from outside the allowlist.
