# Tech stack

The default stack, why each part is there, and what was declined. It's a small-team stack: static pages, one managed backend, git as the control plane, and no build dependencies.

## The layers

| Layer | Choice | Why | Notes |
|---|---|---|---|
| **Pages** | Vanilla HTML, CSS and JS. No framework, no bundler, **no npm dependencies** | Nothing to upgrade or audit, and the build stays readable. The page can also be one self-contained file that works embedded or opened from disk | `src/` holds the sources. `scripts/build.mjs` joins them into `index.html`, and `npm run site` writes `dist/` (one pre-rendered page per view and per item) |
| **Runtime for tooling** | Node 20+ (`.node-version` pins 22) | Built-in `node --test`, `fetch` and `crypto`, so there's nothing to install | Tests are `tests/*.test.mjs` with `node:test` and `node:assert/strict` |
| **Pure logic** | `src/core.js`: dates, escaping (`esc`), link safety (`safeUrl`), ids, share links | It's unit-testable without a DOM, and it's reused by edge functions through a built copy (`core.mjs`) | Logic that doesn't touch the page always goes here, with a test |
| **Hosting** | Cloudflare Workers static assets (`wrangler.jsonc`), built by **Workers Builds** from git | Free, fast, and no deploy key stored in GitHub, because Cloudflare pulls from the repo | `workers_dev: false` and `preview_urls: false`, so no second public copy exists. `_headers` sets HSTS, nosniff, frame-ancestors and Permissions-Policy |
| **Edge code** | One small Worker (`worker/index.js`) on one path only | Everything else stays a static file | It serves the raw data file only to the database, with a shared secret |
| **Backend** | **Supabase**: Postgres with row-level security on and **no policies**. All access goes through `SECURITY DEFINER` functions | The page carries the publishable key, so everything reachable is public. Functions are the only door | Extensions: `pg_cron` (scheduled jobs, including the "workflow clock" that starts GitHub workflows), `http`, `pgvector`. Secrets live in **Vault** |
| **Server functions** | Supabase Edge Functions (Deno), `verify_jwt: false`; **each checks its own callers** | Anything that needs a server: email, AI calls, background jobs | Outbound fetches go only to allowlisted https hosts, and every redirect is checked before it is followed |
| **Bot protection** | Cloudflare Turnstile | Invisible check before an anonymous session or an admin sign-in | Loaded from its own host, and named in the CSP |
| **Map** (optional) | MapLibre GL, vendored in `assets/vendor/`, with OpenFreeMap tiles | Free, no key, no account. Vendoring means it changes only when the folder does | The one tile host is in the CSP |
| **CDN scripts** | Only with an **SRI hash** and an exact version | A changed file is refused | Example: supabase-js from jsDelivr |
| **Fonts** | Google Fonts, named by the theme file | | The theme's first line names its stylesheet |
| **CI** | GitHub Actions, `permissions: contents: read`, actions pinned to SHAs, **Dependabot** for actions and the project's packages (packages after a 14-day cooldown) | | Short jobs use `ubuntu-slim` with `timeout-minutes`. Only Playwright, the nightly Dump and other heavy jobs use a full runner (`ubuntu-slim` stops every job at 15 minutes) |
| **Publishing identity** | A **GitHub App bot** (`<project>-bot`), its key in a `publish` environment limited to `main` | The built-in token can't be exempted from branch rulesets. An App can, and only it pushes `main` and `production` | Rulesets: "Protect main" and "Protect production" |
| **Environments** | **staging** (built from `main`, behind Cloudflare Access, its own database) and **production** (built from the `production` branch) | Every merge is seen on staging before visitors see it | Per-environment public settings live in `config/environments.json`, selected with `SITE_ENV=staging` |
| **Browser tests** | Playwright, installed only in the workflow from the synced lockfile in `tools/browser/` (`npm ci --ignore-scripts`) | Smoke tests the deployed site, tied to one exact build revision | Its helpers are unit-tested without Playwright. The playbook upgrades its version |
| **Monitoring** | An hourly Health workflow plus a `health()` database function behind a token | Checks the database's own report and that the live addresses answer with the real page (not an error, and not an Access sign-in page), the dated guards, and the last dump's age | Every step has a time limit; it opens, updates and closes one issue per problem |
| **Interface docs** | `docs/api/openapi.json` (OpenAPI 3.1), read locally through Swagger UI (`npm run api-docs`, from the `tools/api-docs/` lockfile) | One document for every interface: the RPC functions, external or internal, each edge function, and every outside host (`outboundHosts` for names built at run time) | `guard:openapi` keeps it matched to the code; the page listens on 127.0.0.1 only and is never deployed |
| **Backups** | The database plan's own backups, or, on the free plan, a nightly Dump workflow under an exception: encrypted on the runner to an offline key, kept in one private bucket | A restore drill at least every 92 days proves them (`docs/runbooks/backup-and-restore.md` in a project) | A failed dump opens a `backup` issue |
| **Analytics** | First-party: a counting function and an `events` table. No cookies, no IPs, no third parties | Privacy by design. Global Privacy Control and Do Not Track are honoured | Coarse buckets only, deleted after 13 months |
| **Scheduled AI work** | A Claude scheduled task with skills (one per data "lane"), a fetch guard hook, writing only to a data branch | Untrusted web data never reaches `main` without a gate | See `core/runbooks/untrusted-data-pipeline.md` |
| **Docs** | Markdown in the repo, with **Mermaid** diagrams (GitHub draws them) | Diagrams are diffable and tested | Legend colours: purple for our code, teal for third-party services, grey for destinations, coral for failure paths, a dashed outline for platforms |

## Repo layout (the template)

```
AGENTS.md  CLAUDE.md (→ @AGENTS.md)  README.md  CHANGELOG.md  LICENSE
src/            sources: index.html, core.js, app.js, styles/base.css, themes/<theme>.css
scripts/        build.mjs (+ --check, --site), validate, health, smoke, changelog, fn-fingerprint, release-check, ops-check,
                risk-gate, dependencies, migration-rules, sbom, playbook-drift, playbook-guards
tests/          *.test.mjs: unit tests plus guard tests (baseline, security, design, docs, release)
db/             schema-fingerprint.sql, migrations/NNN_name.sql (numbered, safe to run twice), README.md, test/run.sh
supabase/functions/<name>/   index.ts plus pure .mjs helpers that tests can import
worker/         index.js (one path)
config/         environments.json
tools/browser/  the browser the smoke test drives, locked (package.json + package-lock.json)
tools/api-docs/ Swagger UI for the local interface page, locked the same way
data/           data files plus their JSON schema
docs/           README.md (index), development.md, design-system.md, architecture/, runbooks/, adr/, research/, security/
.github/        workflows/, pull_request_template.md, dependabot.yml, CODEOWNERS
.claude/skills/ project skills
wrangler.jsonc  package.json (scripts only)  .node-version
```

## `package.json` scripts (the contract)

| Script | Does |
|---|---|
| `npm run build` | sources → the built page |
| `npm test` | `node --test --test-timeout=60000` (each test file has a time limit) |
| `npm run validate` | the data files against their schema |
| `npm run check` | all three, plus `build --check` (built files are fresh). CI runs exactly this |
| `npm run site` | the built page → `dist/`, for the hosting platform |

## The check contract on other stacks

The process doesn't depend on the stack; the one contract is **a single local command that runs every check, and CI runs exactly that command**. On another stack, keep the contract and swap the tools. A Python service on a past project used:

| Part | Node default | Python, as used on a past project |
|---|---|---|
| The one check | `npm run check` | lint, then the import-boundary check, then the tests, chained in one script |
| Lint | (none needed for vanilla JS) | `uv run ruff check .` |
| Layer guard | `guard:layers` (`tests/layers.test.mjs`, from `config/architecture.json`) | an import linter; the python-service stack now has `guard:layers` too |
| Tests | `node --test --test-timeout=60000` | `uv run pytest` (tests needing Postgres, Docker or a browser in their own CI jobs) |
| Dependencies | none | `uv` with a committed lock file |
| Built files | `build --check` | a test that the committed bundle matches its sources |

Everything else carries over unchanged: the go-aheads, draft PRs, guard tests mutated once, ADRs, reviews and the close-out.

## Declined, and why

| Option | Why not |
|---|---|
| A framework or bundler | Dependencies to upgrade and audit, for a site that doesn't need them |
| Third-party analytics | Privacy promise. First-party counting answers the questions |
| Running the checks in Cloudflare builds to save Actions minutes | It would double the build minutes on the free plan (running out stops every deploy), and branch builds would run untrusted branches with build secrets |
| Making the repo public for free Actions minutes | Only if the code can be public. Decide it in an ADR, once |
| Automatic migrations on merge, or a production-writing token in CI | A person-run, proved step is safer than a key that can write production |
| Bot Fight Mode, or gating the public data file | It hurts real users and search crawlers more than scrapers |
