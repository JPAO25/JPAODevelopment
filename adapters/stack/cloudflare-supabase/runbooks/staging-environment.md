# Runbook: a staging environment

The goal is that every merge is seen on a real copy before visitors see it, **without staging ever being able to take production down**.

## The shape

| | Staging | Production |
|---|---|---|
| Address | `staging.<domain>` behind Cloudflare Access (the owner's email code, plus a service token for the smoke test) | `<domain>`, `www.<domain>` |
| Built from | `main`, on every push (`SITE_ENV=staging npm run site`, Worker `<project>-staging`, `wrangler deploy --env staging`) | the `production` branch (Worker `<project>`) |
| Database | its own project (`<project>-staging`) | `<project>` |
| Looks like | the site, with a "Staging" banner, "[Staging]" titles and `noindex` | the site |
| Settings | `config/environments.json` → `staging` (public values only) | `→ production` |

The committed built file is always **production**. `SITE_ENV` changes only the `dist/` build. **Its older name was `SL_ENV`.** A `scripts/build.mjs` from before the change ignores `SITE_ENV` and would build staging as production, open to search engines, so copy the new script before you rename the setting.

## Setup, in order (check the live site after every step that touches the platform)

1. **The staging database:** a new project. Apply every migration in order and prove them (`migrations.md`). Create its own vault secrets (never copy production's).
2. **The staging Worker:** add `env.staging` to `wrangler.jsonc` (its own name and route, `workers_dev: false`, `preview_urls: false`). Add a second Workers Builds trigger on `main` with the staging build and deploy commands.
3. **Access, field by field:**
   - Zero Trust → Access → Applications → Add → Self-hosted;
   - **Subdomain:** `staging`; **Domain:** `<domain>` (the dropdown). ⚠️ **An empty Subdomain protects the live site.** Read the full address back before saving;
   - policy **Owner** (Include: Emails = the owner's address);
   - Save → **check the live site at once.** If it shows a sign-in page, delete the app.
4. **The smoke-test service token:** Access → Service Tokens → create `github-smoke-test` (1 year; put the renewal date in the runbook). Add a policy **Smoke test** on the staging app, with action Service Auth and include that token. Put the client ID and secret in the GitHub `staging` environment (deployment branches: `main` only).
5. **Health tokens:** each database's own token goes into the `health` environment (and `publish`, if Release reads it). Never use repository-level secrets.
6. **The `production` branch and ruleset:** see the **release** skill, one-time setup.
7. **The switch:** set the production Worker's build branch to `production`, run one Release, check the live site, and confirm the build came from `production`.

## Keep it awake and honest

- The Health workflow checks production only. A free database project pauses after about a week without activity, so open staging (or call its `health()`) at least weekly, or keep it on a paid plan.
- Release refuses unless the staging and production **schema fingerprints** match.
- Staging is smoke-tested at Release, for the exact commit.
