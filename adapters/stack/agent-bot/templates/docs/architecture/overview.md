# {{PROJECT}}: overview

{{PROJECT}} is a scheduled bot. Each run fetches from allowlisted sources, keeps only clean items, and writes `data/items.json`. Web content is untrusted data: it never steers code, secrets or where the bot goes next.

```mermaid
flowchart LR
  clock["Dependable clock<br/>or the owner"] --> run["Run workflow<br/>run.yml"]
  run --> guard["Fetch guard<br/>src/guard.mjs"]
  guard --> sources["Allowlisted sources<br/>config/sources.json"]
  guard --> clean["Clean items<br/>known fields only"]
  clean --> data["data/items.json"]
  kill["Kill switch"] -.-> run

  classDef code fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef outside fill:#F1EFE8,stroke:#5F5E5A,color:#2C2C2A
  class run,guard,clean,data code
  class clock,sources,kill outside
```

| Part | Where | What it does |
|---|---|---|
| The run | `src/bot.mjs` | One run: kill switch, budget, fetch, clean, write; an empty run fails |
| The guard | `src/guard.mjs` | https only, allowlisted hosts on every redirect hop, budgets, item cleaning |
| Sources | `config/sources.json` | The allowlist and the sources; adding a host is a supplier decision |
| Settings | `config/environments.json` | Per environment: on or off, budgets, the data branch |
