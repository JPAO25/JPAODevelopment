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
| Check | `.github/workflows/ci.yml` | PRs ready for review, pushes to `main` (not the bot's) | `npm run check`; on `main`, rebuilds stale built files | Only `publish`, as the bot |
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
