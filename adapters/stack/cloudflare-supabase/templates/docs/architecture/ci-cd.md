# CI and deploys

GitHub checks the code; Cloudflare Workers Builds deploys `main` to **staging** and `production` to **{{DOMAIN}}**. Only the `{{BOT_LOGIN}}` GitHub App pushes either branch directly.

```mermaid
flowchart LR
  dev["Branch + draft PR<br/>npm run check first"] --> check["Check<br/>ci.yml"] --> merge["Merge to main"] --> stg["staging.{{DOMAIN}}"]
  release["Release<br/>release.yml, owner only"] --> smoke["Staging smoke test"] --> prod["production branch<br/>bot pushes"] --> site["{{DOMAIN}}"]
  prod --> psmoke["Smoke test<br/>smoke.yml"]
  dump["Dump<br/>dump.yml, nightly, only under the free-plan exception"] -.-> store["Private bucket<br/>encrypted dumps"]
{{#PROFILE standard advanced}}
  health["Health<br/>health.yml, hourly"] -.-> site
{{/PROFILE}}

  classDef gh fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef cfc fill:#F1EFE8,stroke:#5F5E5A,color:#2C2C2A
  classDef owner fill:#FAEEDA,stroke:#854F0B,color:#412402
{{#PROFILE standard advanced}}
  class dev,check,merge,smoke,prod,psmoke,health,dump gh
{{/PROFILE}}
{{#PROFILE lightweight}}
  class dev,check,merge,smoke,prod,psmoke,dump gh
{{/PROFILE}}
  class stg,site,store cfc
  class release owner
```

| Workflow | File | Runs on | What it does | Can write |
|---|---|---|---|---|
| Check | `.github/workflows/ci.yml` | PRs ready for review, pushes to `main` (not the bot's) | Each new package's age, the code scan, the playbook's direct guards, then `npm run check`; on `main`, rebuilds stale built files | Only `publish`, as the bot |
| Release | `.github/workflows/release.yml` | By hand, owner only | Smoke-tests staging if needed, checks the databases match and that no dated guard is past due, pushes `production`, tags the version | As the bot |
| Dump | `.github/workflows/dump.yml` | Nightly, when `DUMP_BUCKET` is set (the `backup.nightly-dump` exception) | Encrypts a dump of production on the runner, uploads it, confirms it, then records its time (`docs/runbooks/backup-and-restore.md`) | The bucket; `settings.last_dump_at`; a `backup` issue on failure |
| Smoke test | `.github/workflows/smoke.yml` | Every push to `production`; staging by hand | Opens the deployed site in a browser for this exact commit | Issues |
{{#PROFILE standard advanced}}
| Health | `.github/workflows/health.yml` | Hourly | Live addresses, the database's `health()`, dated guards and the dump's freshness | One `health` issue |
{{/PROFILE}}

## Declined by the owner

| Option | Why not |
|---|---|
| | |

## When the code scan fails

The scan (`node scripts/static-analysis.mjs --scan`) runs only in Check: it installs its scanner from `tools/sast/requirements.txt`, checks every hash, and reads every code file with the rules in `tools/sast/rules.yml`.

| It says | Do |
|---|---|
| A file, a line and a rule | Fix the line. If it's safe as it is, put a comment on it, or on the line above: the word `nosemgrep`, a colon, the rule, two hyphens and the reason. The summary shows the reviewer every new one |
| "not fully read" or "not scanned" | The scanner can't read that file. Fix the syntax error it names. For new syntax it doesn't know yet, write that line another way until the playbook's next version of the scanner |
| "couldn't install", or the age step says "couldn't read" | The package index is unreachable: nothing was checked, and that isn't a pass. Look at `status.python.org`, wait, and run the failed job again. That's right here, unlike after a failed test: the change didn't cause it |
| "couldn't install" for more than a day, with an urgent fix waiting | The owner decides. A branch rule can be lifted for one merge, and the check is run by hand on `main` afterwards. Record both in the risk register |
