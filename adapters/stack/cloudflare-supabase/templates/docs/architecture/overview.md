# Architecture overview

## Purpose

{{PROJECT}} is a static site with one backend.

## Context

Cloudflare serves the pages, Supabase holds the data, and GitHub holds the code and runs the checks. No framework, no bundler, no npm dependencies.

```mermaid
flowchart TB
  subgraph GH["GitHub"]
    repo["Repo<br/>Node 22, no dependencies"]
    actions["Actions<br/>Check, Release, Smoke, Health"]
  end
  subgraph CF["Cloudflare"]
    builds["Workers Builds"]
    assets["Static assets<br/>dist/"]
  end
  subgraph SB["Supabase"]
    pg["Postgres<br/>RLS, functions only"]
  end
  GH -- "push to production / main" --> CF
  CF -- "pages" --> browser["Browser<br/>vanilla JS"]
  browser -- "API calls" --> pg

  classDef ours fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef platform fill:none,stroke:#5F5E5A,stroke-width:1.5px,stroke-dasharray:6 4
  class repo,actions,builds,assets,pg,browser ours
  class GH,CF,SB platform
```

## Parts

The parts of the code, as `config/architecture.json` declares them. `guard:layers` fails when one isn't named here, or when a file is in none.

| Part | Where | What it does | May use |
|---|---|---|---|
| **Core** | `src/core.js` | Logic that doesn't touch the page: escaping, safe links | Nothing: not the page, the network or browser storage |
| **Page** | `src/app.js` | Everything that touches the page | Core, which the build puts before it |
| **Build and operations** | `scripts` | Builds the page, checks the data and the live site | Core, the playbook's own scripts, Node.js, and Playwright for the smoke test |
| **Edge code** | None yet | A server function or a Worker, when the project has one | Core |

## Main flows

- **A visit:** the browser loads the page from Cloudflare. A page that needs data then calls the database's public functions with the publishable key.
- **A change:** a pull request, the check, staging, then a Release to production (`docs/architecture/ci-cd.md`).

## Where it runs

Two environments: staging, built from `main`, and production, built from `production`, each with its own database (`config/environments.json`).

## Known risks

The open ones, with owners and dates, are in `docs/security/risk-register.md`. By design: every function the publishable key can call is public, so each checks and limits its own callers.
