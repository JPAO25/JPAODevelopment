# Database

Supabase Postgres. The page carries the publishable key, so every table has row-level security on with **no policies**, and all access goes through functions. Public functions limit each caller (`read_guard`) and are allowlisted in `tests/playbook.config.mjs`.

```mermaid
flowchart LR
  page["Browser<br/>publishable key"] -- "rpc: allowlisted functions only" --> fns["Public functions<br/>read_guard first"]
  fns --> tables["Tables<br/>RLS on, no policies"]
  internal["Private helpers<br/>client_bucket, read_guard"] --> tables

  classDef ours fill:#EEEDFE,stroke:#534AB7,color:#26215C
  class page,fns,tables,internal ours
```

| Table | What it holds | Written by |
|---|---|---|
| `settings` | Non-secret settings and kill switches | Migrations, the owner |
| `rate_hits` | Salted address hashes for per-minute limits, kept a minute | `read_guard()` |

## Scheduled jobs

| Job | When | Does |
|---|---|---|
| (none yet) | | |
