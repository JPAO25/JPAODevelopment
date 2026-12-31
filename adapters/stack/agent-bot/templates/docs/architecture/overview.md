# {{PROJECT}}: overview

## Purpose

{{PROJECT}} is a scheduled bot. Each run fetches from allowlisted sources, keeps only clean items, and writes `data/items.json`.

## Context

Web content is untrusted data: it never steers code, secrets or where the bot goes next.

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

## Parts

The parts of the code, as `config/architecture.json` declares them. `guard:layers` fails when one isn't named here, or when a file is in none.

| Part | Where | What it does | May use |
|---|---|---|---|
| **Run** | `src/bot.mjs` | One run: kill switch, budget, fetch, clean, write; an empty run fails | The Fetch guard, Node.js |
| **Fetch guard** | `src/guard.mjs` | https only, allowlisted hosts on every redirect hop, budgets, item cleaning | Nothing: it never reaches the network or the environment itself |

Two settings files steer them: `config/sources.json` (the allowlist and the sources; adding a host is a supplier decision) and `config/environments.json` (per environment: on or off, budgets, the data branch).

## Main flows

- **A run:** the clock or the owner starts it; it stops if the kill switch is on, fetches each source through the guard, and writes the clean items.

## Where it runs

In GitHub Actions, from `.github/workflows/run.yml`: staging by default, production only for the owner.

## Known risks

The open ones, with owners and dates, are in `docs/security/risk-register.md`. By design: a source can send anything, so only known fields are kept, with limits.
