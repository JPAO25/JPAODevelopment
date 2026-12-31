# Security baseline

These rules came out of a full security review that found one High, five Medium and seven Low risks. **Most shared one cause: a convenient default left in place.** Fixing those instances wasn't enough, because new code (much of it written with an AI) meets the same defaults. So the lessons became rules, and every rule that can be checked is checked on every PR.

Changing a rule takes a new ADR that says why. **AI assistants follow these rules too.** `AGENTS.md` summarises them for any agent.

## The rules

### Database (any database reachable with a public key)

| # | Rule | Enforced by |
|---|---|---|
| 1 | **Nothing is public by default.** Every `SECURITY DEFINER` function is revoked from `anon` and `authenticated` in the migration that creates it, unless it's meant to be public. (Some hosted databases grant new functions to both automatically; the stack adapter says if yours does.) | `guard:db-grants` |
| 2 | **The public list is short and deliberate.** There's an allowlist of functions callable with the public key, and another for signed-in users. Adding a name is a security decision, made in the PR | `guard:db-grants`: the allowlists |
| 3 | **Tables keep row-level security on with no policies.** All access goes through functions that act only on the caller's own data, or that check for an admin themselves (e.g. `aal2` + an app_metadata flag) | `guard:rls` |
| 4 | **Every public function limits each caller**: a per-address limit first (a `read_guard()` helper), then a shared cap, plus a daily cap for anything that writes. Over a limit, answer **HTTP 429** and let the page fall back | `guard:rate-limit` |
| 5 | **A visitor's address comes from the edge**: `cf-connecting-ip` (or `x-real-ip`), **never `x-forwarded-for`**, whose first entry the caller chooses. Store only a salted hash, for under an hour (two days for day-long counters) | `guard:client-address` |
| 6 | **Secrets live in a vault**, generated inside the database where possible, and compared by digest. Settings that aren't secret go in a `settings` table | review |
| 7 | **Public diagnostics say little:** names, counts and ages at most. Detail needs a token | review |

### Edge and server functions

| # | Rule | Enforced by |
|---|---|---|
| 8 | **Each function checks its own callers.** Public ones rate-limit as in rule 4. Job functions require their vault secret before doing anything | review |
| 9 | **Outbound fetches go only to allowlisted https hosts, and every redirect is checked before it is followed.** Never fetch an address taken from user input or a third party's answer without that check. The one exception is a webhook to a customer's address: `core/engineering/events-and-webhooks.md`, rule 9 | `guard:fetch-allowlist` |
| 10 | **Allowed browser origins are the site's own.** After changing them, test from the live site | review |

### The site

| # | Rule | Enforced by |
|---|---|---|
| 11 | **All data placed in HTML is escaped** (`esc()`), and **links from data are http(s) only** (`safeUrl()`). JSON placed inside `<script>` escapes `<`, `>`, `&`, U+2028 and U+2029. Calendar or other text formats strip lone CRs | `guard:html-escape` |
| 12 | **A strict CSP:** one inline script pinned by hash, named hosts only, and **SRI on every CDN file** (exact version). A new host is a security decision | review: the build pins the inline script's hash; SRI and hosts in review |
| 12b | **Response headers stay on:** `nosniff`, HSTS with `includeSubDomains`, `frame-ancestors 'self'` (`'none'` for admin), a Permissions-Policy, and `no-store` plus `no-referrer` on admin | review: a test of the deployed site, which Release waits for where the stack has one |
| 12c | **No second public copy:** `workers_dev: false`, `preview_urls: false` | review |

### The repository and its automation

| # | Rule | Enforced by |
|---|---|---|
| 13 | **No secrets in the repository**: no keys, tokens or `.env` files. This matters more when the repo is private and free secret scanning doesn't apply. The publishable key and project URL are public by design | `guard:secrets` |
| 14 | **Changes reach `main` only through PRs** with `check` green. Only the bot pushes directly | `guard:platform-drift`: the "Protect main" ruleset is as declared; review: who may bypass it |
| 15 | **Workflows are read-only by default.** Writes are granted per job, never to PR runs. Actions are pinned to commit SHAs, and a dependency bot proposes updates. Environments are limited to `main` and use `deployment: false`. Outside values never go straight into a script, and an outsider can start only jobs with no secret and no write access (`process/ci-standard.md`) | `guard:workflows` |
| 16 | **Data from the web is untrusted input.** It goes only to a data branch, a gate validates it, and new link hosts are held for a person to look at | `guard:fetch-allowlist`, `guard:untrusted-items` where the stack ships a fetch pipeline; review: the gate, `runbooks/untrusted-data-pipeline.md` |

### Process

| # | Rule |
|---|---|
| 17 | Every PR answers the **security checklist** in the PR template |
| 18 | Every finding goes in the **risk register**, with a status, evidence and any residual. Accepted risks are re-checked at each review |
| 19 | **Review before each busy season**, and after any change to who can call the database, the functions, the workflows or the hosting |
| 20 | AI assistants follow these rules (`AGENTS.md`) |

### Standard, threat models and findings

| # | Rule | Enforced by |
|---|---|---|
| 21 | **The baseline names its standard**: OWASP ASVS 5.0 Level 2 and the OWASP Top 10:2025 by default, plus the OWASP Top 10 for LLM Applications 2026 and the Agentic Top 10 for features that use a model or an agent (NIST SP 800-53 or another where a customer or law requires it). The rules above are how this stack meets it | review: ADR-0001 |
| 22 | **Every ADR with security stakes has a threat model** in its Security section: the assets, entry points, trust boundaries and the mitigation for each threat | review: the ADR template, the security reviewer |
| 23 | **Findings have deadlines by severity**: Critical and High within 1 day, Medium within 7 days, Low by the next Release. An open Critical or High blocks Release, and a row the gate can't read blocks it too | `guard:risk-register` (warns in the check; blocks at Release); review: the Due column for Medium and Low |
| 24 | **Accepting a risk is the owner's decision, and it expires**: High after 30 days, Medium after 90, Low after 180. Critical is never accepted. At expiry it is fixed or accepted again with a fresh reason | `guard:risk-register` (Critical and High); review: the Expires column for Medium and Low |
| 25 | **Normalise input before judging it**: Unicode form, case, path segments (`..`, `%2e`), and digits outside ASCII. Prefer allowlists to denylists | review: unit tests with hostile cases |
| 26 | **Attack your controls after they pass review.** Keep a list of hostile inputs for each control and rerun it whenever the control changes | review: a hostile-input test file per control; the code review attacks security changes (the **code-review** skill) |
| 27 | **Approvals live where untrusted writers can't reach**: code-host reviews, protected environments, or files only the owner can change. Never a file an agent or a pull request can write | review: rulesets, environment protection |
| 28 | **Every dependency is a decision**: an ADR or a tech-stack entry with its licence, pinned, and upgraded in its own PR. Scan dependencies and secrets on every change where the stack has dependencies | review: a dependency bot, the tech-stack page |

### Data protection

| # | Rule | Enforced by |
|---|---|---|
| 29 | **Classify data before storing it**: public, internal, confidential or personal. A table or column holding personal or confidential data says so in its migration comment | review: `docs/architecture/database.md` |
| 30 | **Keep data only as long as needed**: each class has a retention period and a scheduled deletion (counting data: 13 months) | review: a scheduled job per table, named in the database page |
| 31 | **Encrypt in transit and at rest**: TLS only, the platform's encryption at rest, and field-level protection (hash or encrypt) for personal data where it's practical | review |
| 32 | **Production data never goes to staging or development.** Use generated or anonymised data | review: the staging runbook |
| 33 | **A backup is real only once restored**: automated backups plus a restore drill, at least every quarter, with the result recorded | review: a dated line in the risk register or runbook |

### Suppliers, secrets and real-world effects

| # | Rule | Enforced by |
|---|---|---|
| 34 | **A new outside supplier is assessed before first contact.** Any new data source, API or service gets a short written assessment (who runs it, what a request sends, what comes back, licence, cost, what it can do with our data) and the owner's approval **before** any account, key or request. A source assessment belongs in `docs/research/` | review: the assessment's file, linked from the PR that first calls the supplier |
| 35 | **Secrets never pass through chat.** A secret is generated where it's stored (inside the vault, rule 6), or the owner types it hidden into a local prompt or a vault form. It's never pasted into a conversation, a prompt or a log. A secret check covers the repository, its full history and everything published (data files, snapshots), and never prints what it finds | `guard:secrets`; review: a secret-check command over the full history, run before any push that touches settings or data handling |
| 36 | **An account with real-world effect is sandbox-only unless the owner decides otherwise in an ADR.** For money, orders, messages or anything else that can't be undone, only sandbox or test credentials are stored. The live address is refused in code, and a guard fails if it appears anywhere in code, settings or published data | review: a guard test that searches for the live address, where the project adds one; the client refuses it at runtime |
| 37 | **Anything that acts on its own has a kill switch** that stops it, cancels what it has pending and survives a restart, in at most two deliberate steps by the owner, without a deploy | `guard:kill-switch`: the switch is read before anything runs; review: cancelling pending work and surviving a restart, in the ADR's Reliability section, and a drill against stand-ins before first use |

## The risk register (`docs/security/risk-register.md`)

- **Statuses:** *Open*, *Fixed* (in code, with evidence), *Mitigated* (the residual is stated), *Accepted* (with the reason and a compensating control), *Verify*, *Fixed (verified)* (a dashboard setting confirmed).
- **Columns:** ID (R-nn, never reused) | Risk | OWASP | Severity | Status | Due (rule 23) | Closed by | Date | Expires (accepted risks, rule 24) | Residual and notes.
- **Severity:** Critical, High, Medium, Low, Info. OWASP Top 10:2025 (IDs written with their edition, such as `A01:2025`) or the API Top 10 (2023). A register started before 2025 keeps its 2021 IDs, marked `:2021`, until each row is retagged.
- **When you close a risk,** link the PR or migration, give the date and the residual, and add a test that would catch it coming back.
- Dated review reports in `docs/security/` are snapshots. The register is the one kept up to date.

## False positives

A guard test may fire on something legitimate, such as a string that looks like a key. **Fix the test's pattern or allowlist in the same PR, with a reason. Never skip the test.**
