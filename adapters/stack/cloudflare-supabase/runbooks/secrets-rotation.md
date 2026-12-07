# Runbook: secrets, where they live and how to rotate them

**Never in the repo.** Public values (the publishable database key, the project URL, a bot-check site key) live in `config/environments.json` and are public by design. Everything else lives in one of these:

| Secret | Lives in | Read by | Rotate |
|---|---|---|---|
| Bot GitHub App private key | GitHub environment `publish` (deployment branches: `main`) | Jobs that push (Check publish, the data gate, Release) | App settings → generate a new key → replace `BOT_PRIVATE_KEY` → delete the old key |
| Health tokens (per environment) | The `health` and `publish` environments; the database keeps only its digest (`settings.health_token_sha256`) | Health and Release | Make a new token, update the GitHub secrets, then the digest in `settings`; Release fails closed until both match |
| Access service token (smoke test) | Cloudflare Access, copied into the `staging` environment | Smoke test (staging job) | Create a new token, add it to the Service Auth policy, update both secrets, delete the old one. **Expires yearly**: put the date in the runbook |
| Build secret (e.g. a curation token) | Workers Builds variables **and** the database vault | Hosting build | Regenerate in the vault, then update the build variable |
| Worker or database shared secret | Worker secret **and** the database vault | Worker, `pg_net` job | Regenerate in the vault, then `wrangler secret put` |
| Email or other API keys | Edge function secrets **and** the vault | The function | The provider dashboard, then `supabase secrets set` |
| Workflow-clock token (DB → GitHub dispatch) | Database vault | `pg_cron` | A fine-grained PAT, `actions:write` on one repo. Replace it in the vault and revoke the old one |

## Rules

- Compare tokens **by digest** in the database, never in plain text.
- One secret, one purpose, one environment. **No repository-level secrets** for tokens.
- After rotating, run what uses it (Health, the smoke test, a manual gate run) and check the live site.
- Record the rotation and the next expiry date in the risk register or the runbook.
