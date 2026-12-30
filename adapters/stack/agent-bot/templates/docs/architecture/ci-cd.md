# CI and runs

| Workflow | File | Runs on | What it does | Can write |
|---|---|---|---|---|
| Check | `.github/workflows/ci.yml` | PRs ready for review, pushes to `main` | The playbook's direct guards, each new package's age, the code scan, then `npm run check`: the bot's tests and the playbook's guards | Nothing |
| Run | `.github/workflows/run.yml` | By hand, or a dependable clock through the API. Production: `main`'s workflow runs it only for the owner, after they approve it in the `production` environment, which holds its secrets | One run of the bot for an environment | Nothing (publishing is the data gate's job) |

## When the code scan fails

The scan (`node scripts/static-analysis.mjs --scan`) runs only in Check: it installs its scanner from `tools/sast/requirements.txt`, checks every hash, and reads every code file with the rules in `tools/sast/rules.yml`.

| It says | Do |
|---|---|
| A file, a line and a rule | Fix the line. If it's safe as it is, put a comment on it, or on the line above: the word `nosemgrep`, a colon, the rule, two hyphens and the reason. The summary shows the reviewer every new one |
| "not fully read" or "not scanned" | The scanner can't read that file. Fix the syntax error it names. For new syntax it doesn't know yet, write that line another way until the playbook's next version of the scanner |
| "couldn't install", or the age step says "couldn't read" | The package index is unreachable: nothing was checked, and that isn't a pass. Look at `status.python.org`, wait, and run the failed job again. That's right here, unlike after a failed test: the change didn't cause it |
| "couldn't install" for more than a day, with an urgent fix waiting | The owner decides. A branch rule can be lifted for one merge, and the check is run by hand on `main` afterwards. Record both in the risk register |
