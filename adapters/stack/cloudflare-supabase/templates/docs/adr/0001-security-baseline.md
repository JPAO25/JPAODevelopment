# ADR-0001: Security baseline

**Status:** Accepted ({{TODAY}}). Changing a rule needs a new ADR that says why.
**Deciders:** {{OWNER}} (owner). Adopted from the project playbook v{{PLAYBOOK_VERSION}}.


These rules came out of a full security review that found one High, five Medium and seven Low risks. **Most shared one cause: a convenient default left in place.** Fixing those instances wasn't enough, because new code (much of it written with an AI) meets the same defaults. So the lessons became rules, and every rule that can be checked is checked on every PR.

Changing a rule takes a new ADR that says why. **AI assistants follow these rules too.** `AGENTS.md` summarises them for any agent.

## The rules

### Database (Supabase or any Postgres behind a public key)

| # | Rule | Enforced by |
|---|---|---|
| 1 | **Nothing is public by default.** Every `SECURITY DEFINER` function is revoked from `anon` and `authenticated` in the migration that creates it, unless it's meant to be public. (Supabase grants EXECUTE on new functions in `public` to both automatically.) | `guard:db-grants` |
| 2 | **The public list is short and deliberate.** There's an allowlist of functions callable with the public key, and another for signed-in users. Adding a name is a security decision, made in the PR | `guard:db-grants`: the allowlists |
| 3 | **Tables keep row-level security on with no policies.** All access goes through functions that act only on the caller's own data, or that check for an admin themselves (e.g. `aal2` + an app_metadata flag) | `guard:rls` (from `optIns.migrationGuardsFrom`) |
| 4 | **Every public function limits each caller**: a per-address limit first (a `read_guard()` helper), then a shared cap, plus a daily cap for anything that writes. Over a limit, answer **HTTP 429** and let the page fall back | `guard:rate-limit` |
| 5 | **A visitor's address comes from the edge**: `cf-connecting-ip` (or `x-real-ip`), **never `x-forwarded-for`**, whose first entry the caller chooses. Store only a salted hash, for under an hour (two days for day-long counters) | `guard:client-address` |
| 6 | **Secrets live in a vault**, generated inside the database where possible, and compared by digest. Settings that aren't secret go in a `settings` table | review |
| 7 | **Public diagnostics say little:** names, counts and ages at most. Detail needs a token | review |

### Edge and server functions

| # | Rule | Enforced by |
|---|---|---|
| 8 | **Each function checks its own callers.** Public ones rate-limit as in rule 4. Job functions require their vault secret before doing anything | review |
| 9 | **Outbound fetches go only to allowlisted https hosts, and every redirect is checked before it is followed.** Never fetch an address taken from user input or a third party's answer without that check | `guard:fetch-allowlist` |
| 10 | **Allowed browser origins are the site's own.** After changing them, test from the live site | review |

### The site

| # | Rule | Enforced by |
|---|---|---|
| 11 | **All data placed in HTML is escaped** (`esc()`), and **links from data are http(s) only** (`safeUrl()`). JSON placed inside `<script>` escapes `<`, `>`, `&`, U+2028 and U+2029. Calendar or other text formats strip lone CRs | `guard:html-escape` |
| 12 | **A strict CSP:** one inline script pinned by hash, named hosts only, and **SRI on every CDN file** (exact version). A new host is a security decision | review: the build pins the inline script's hash; SRI and hosts in review |
| 12b | **Response headers stay on:** `nosniff`, HSTS with `includeSubDomains`, `frame-ancestors 'self'` (`'none'` for admin), a Permissions-Policy, and `no-store` plus `no-referrer` on admin | review |
| 12c | **No second public copy:** `workers_dev: false`, `preview_urls: false` | review |

### The repository and its automation

| # | Rule | Enforced by |
|---|---|---|
| 13 | **No secrets in the repository**: no keys, tokens or `.env` files. This matters more when the repo is private and free secret scanning doesn't apply. The publishable key and project URL are public by design | `guard:secrets` |
| 14 | **Changes reach `main` only through PRs** with `check` green. Only the bot pushes directly | review: the "Protect main" ruleset |
| 15 | **Workflows are read-only by default.** Writes are granted per job, never to PR runs. Actions are pinned to SHAs, and Dependabot proposes updates. Environments are limited to `main` and use `deployment: false` | `guard:workflows` |
| 16 | **Data from the web is untrusted input.** It goes only to a data branch, a gate validates it, and new link hosts are held for a person to look at | review: the gate (project playbook: untrusted data pipeline) |

### Process

| # | Rule |
|---|---|
| 17 | Every PR answers the **security checklist** in the PR template |
| 18 | Every finding goes in the **risk register**, with a status, evidence and any residual. Accepted risks are re-checked at each review |
| 19 | **Review before each busy season**, and after any change to who can call the database, the functions, the workflows or the hosting |
| 20 | AI assistants follow these rules (`AGENTS.md`) |

## The risk register (`docs/security/risk-register.md`)

- **Statuses:** *Open*, *Fixed* (in code, with evidence), *Mitigated* (the residual is stated), *Accepted* (with the reason and a compensating control), *Verify*, *Fixed (verified)* (a dashboard setting confirmed).
- **Columns:** ID (R-nn, never reused) | Risk | OWASP | Severity | Status | Closed by | Date | Residual and notes.
- **Severity:** Critical, High, Medium, Low, Info. OWASP Top 10:2025 (IDs written with their edition, such as `A01:2025`) or the API Top 10 (2023).
- **When you close a risk,** link the PR or migration, give the date and the residual, and add a test that would catch it coming back.
- Dated review reports in `docs/security/` are snapshots. The register is the one kept up to date.

## False positives

A guard test may fire on something legitimate, such as a string that looks like a key. **Fix the test's pattern or allowlist in the same PR, with a reason. Never skip the test.**
