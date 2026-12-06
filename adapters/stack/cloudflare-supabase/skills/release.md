# Cloudflare + Supabase: the release steps

How the **release** skill is carried out on this stack, with the CI adapter for GitHub Actions. The skill's `SKILL.md` holds the stack-free procedure.

## Starting a Release

**Actions → Release → Run workflow:** branch `main`, confirm `release`, commit empty (the newest commit on `main`), bump **patch**, **minor** or **major**, and `allow_older_data` only on purpose. The run's jobs are `pick`, `smoke` and `release` (`.github/workflows/release.yml`); the last one publishes the GitHub Release page.

Staging is `staging.<domain>`, behind Cloudflare Access. The smoke test passes Access with a service token kept in the GitHub `staging` environment.

## Rolling back

| Need | Do |
|---|---|
| **Fastest, the site only** | Cloudflare dashboard → Workers & Pages → the production Worker → Deployments → the previous one → **Rollback**. It lasts until the next deploy, including the nightly data publish |
| **A feature misbehaving** | `select set_setting('<feature>_on','false')` on the affected database |

## One-time setup

The `production` branch and its "Protect production" ruleset, then the production Worker's build branch switched from `main` to `production`: this adapter's `skills/new-project.md`, Day 2, and `runbooks/staging-environment.md`.
