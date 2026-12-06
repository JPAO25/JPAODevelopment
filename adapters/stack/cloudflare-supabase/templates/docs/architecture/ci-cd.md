# CI and deploys

GitHub checks the code; Cloudflare Workers Builds deploys `main` to **staging** and `production` to **{{DOMAIN}}**. Only the `{{BOT_LOGIN}}` GitHub App pushes either branch directly.

```mermaid
flowchart LR
  dev["Branch + draft PR<br/>npm run check first"] --> check["Check<br/>ci.yml"] --> merge["Merge to main"] --> stg["staging.{{DOMAIN}}"]
  release["Release<br/>release.yml, owner only"] --> smoke["Staging smoke test"] --> prod["production branch<br/>bot pushes"] --> site["{{DOMAIN}}"]
  prod --> psmoke["Smoke test<br/>smoke.yml"]
{{#PROFILE standard advanced}}
  health["Health<br/>health.yml, hourly"] -.-> site
{{/PROFILE}}

  classDef gh fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef cfc fill:#F1EFE8,stroke:#5F5E5A,color:#2C2C2A
  classDef owner fill:#FAEEDA,stroke:#854F0B,color:#412402
{{#PROFILE standard advanced}}
  class dev,check,merge,smoke,prod,psmoke,health gh
{{/PROFILE}}
{{#PROFILE lightweight}}
  class dev,check,merge,smoke,prod,psmoke gh
{{/PROFILE}}
  class stg,site cfc
  class release owner
```

| Workflow | File | Runs on | What it does | Can write |
|---|---|---|---|---|
| Check | `.github/workflows/ci.yml` | PRs ready for review, pushes to `main` (not the bot's) | `npm run check`; on `main`, rebuilds stale built files | Only `publish`, as the bot |
| Release | `.github/workflows/release.yml` | By hand, owner only | Smoke-tests staging if needed, checks the databases match, pushes `production`, tags the version | As the bot |
| Smoke test | `.github/workflows/smoke.yml` | Every push to `production`; staging by hand | Opens the deployed site in a browser for this exact commit | Issues |
{{#PROFILE standard advanced}}
| Health | `.github/workflows/health.yml` | Hourly | Live addresses and the database's `health()` | One `health` issue |
{{/PROFILE}}

## Declined by the owner

| Option | Why not |
|---|---|
| | |
