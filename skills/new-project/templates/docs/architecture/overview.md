# Architecture overview

{{PROJECT}} is a static site with one backend: Cloudflare serves the pages, Supabase holds the data, and GitHub holds the code and runs the checks. No framework, no bundler, no npm dependencies.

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
