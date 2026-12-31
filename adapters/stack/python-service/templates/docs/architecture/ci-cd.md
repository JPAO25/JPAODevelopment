# CI and deploys

| Workflow | File | Runs on | What it does | Can write |
|---|---|---|---|---|
| Check | `.github/workflows/ci.yml` | PRs ready for review, pushes to `main` | Each new package's age, the code scan, the playbook's direct guards, then `bash scripts/check.sh`: the service's tests and the playbook's guards | Nothing |

Deploying is the host's job, from `main` after the check passes; the host and its secret store are named here when they're chosen (an ADR).

## When the code scan fails

The scan (`python3 scripts/static_analysis.py --scan`) runs only in Check: it installs its scanner from `tools/sast/requirements.txt`, checks every hash, and reads every code file with the rules in `tools/sast/rules.yml`.

| It says | Do |
|---|---|
| A file, a line and a rule | Fix the line. If it's safe as it is, put a comment on it, or on the line above: the word `nosemgrep`, a colon, the rule, two hyphens and the reason. The summary shows the reviewer every new one |
| "not fully read" or "not scanned" | The scanner can't read that file. Fix the syntax error it names. For new syntax it doesn't know yet, write that line another way until the playbook's next version of the scanner |
| "couldn't install", or the age step says "couldn't read" | The package index is unreachable: nothing was checked, and that isn't a pass. Look at `status.python.org`, wait, and run the failed job again. That's right here, unlike after a failed test: the change didn't cause it |
| "couldn't install" for more than a day, with an urgent fix waiting | The owner decides. A branch rule can be lifted for one merge, and the check is run by hand on `main` afterwards. Record both in the risk register |

## When the platform settings step fails

It compares the code host's rulesets with `config/platform.json`, on pull requests only, once `optIns.platformDrift` is on. In a public repository it says only that they differ. The owner sees the detail with `GH_TOKEN=$(gh auth token) python3 scripts/platform_drift.py --compare`.

| It says | Do |
|---|---|
| The settings differ | If nobody meant it, put the setting back and find out who changed it. If it was on purpose, merge the matching `config/platform.json`, then update the other open branches |
| "Couldn't read" | Nothing was compared, and that isn't a match. Look at `githubstatus.com`, wait, and run the failed job again |
| "Not available" | The plan has no rulesets, so nothing protects `main`. Upgrade, or record a risk and an exception for `platform.rulesets` |
| A check by hand is due | Look at the setting yourself. Write the new date only when it's right |
