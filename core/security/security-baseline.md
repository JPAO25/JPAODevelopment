# Security baseline

These rules came out of a full security review that found one High, five Medium and seven Low risks. **Most shared one cause: a convenient default left in place.** Fixing those instances wasn't enough, because new code (much of it written with an AI) meets the same defaults. So the lessons became rules, and every rule that can be checked is checked on every PR.

Changing a rule takes a new ADR that says why. **AI assistants follow these rules too.** `AGENTS.md` summarises them for any agent.

## The rules

### Database (any database reachable with a public key)

| # | Rule | Enforced by |
|---|---|---|
| 1 | **Nothing is public by default.** Every `SECURITY DEFINER` function is revoked from `anon` and `authenticated` in the migration that creates it, unless it's meant to be public. (Some hosted databases grant new functions to both automatically; the stack adapter says if yours does.) | `baseline.test.mjs` rule 1 |
| 2 | **The public list is short and deliberate.** There's an allowlist of functions callable with the public key, and another for signed-in users. Adding a name is a security decision, made in the PR | `baseline.test.mjs` allowlists |
| 3 | **Tables keep row-level security on with no policies.** All access goes through functions that act only on the caller's own data, or that check for an admin themselves (e.g. `aal2` + an app_metadata flag) | review |
| 4 | **Every public function limits each caller**: a per-address limit first (a `read_guard()` helper), then a shared cap, plus a daily cap for anything that writes. Over a limit, answer **HTTP 429** and let the page fall back | `baseline.test.mjs` rule 2 |
| 5 | **A visitor's address comes from the edge**: `cf-connecting-ip` (or `x-real-ip`), **never `x-forwarded-for`**, whose first entry the caller chooses. Store only a salted hash, for under an hour (two days for day-long counters) | `baseline.test.mjs` rule 3 |
| 6 | **Secrets live in a vault**, generated inside the database where possible, and compared by digest. Settings that aren't secret go in a `settings` table | review |
| 7 | **Public diagnostics say little:** names, counts and ages at most. Detail needs a token | `security.test.mjs` |

### Edge and server functions

| # | Rule | Enforced by |
|---|---|---|
| 8 | **Each function checks its own callers.** Public ones rate-limit as in rule 4. Job functions require their vault secret before doing anything | review |
| 9 | **Outbound fetches go only to allowlisted https hosts, checked again after redirects.** Never fetch an address taken from user input or a third party's answer without that check | tests of the fetch library |
| 10 | **Allowed browser origins are the site's own.** After changing them, test from the live site | review |

### The site

| # | Rule | Enforced by |
|---|---|---|
| 11 | **All data placed in HTML is escaped** (`esc()`), and **links from data are http(s) only** (`safeUrl()`). JSON placed inside `<script>` escapes `<`, `>`, `&`, U+2028 and U+2029. Calendar or other text formats strip lone CRs | unit tests, `embed.test` |
| 12 | **A strict CSP:** one inline script pinned by hash, named hosts only, and **SRI on every CDN file** (exact version). A new host is a security decision | `security.test`, `site.test` |
| 12b | **Response headers stay on:** `nosniff`, HSTS with `includeSubDomains`, `frame-ancestors 'self'` (`'none'` for admin), a Permissions-Policy, and `no-store` plus `no-referrer` on admin | `site.test` |
| 12c | **No second public copy:** `workers_dev: false`, `preview_urls: false` | review |

### The repository and its automation

| # | Rule | Enforced by |
|---|---|---|
| 13 | **No secrets in the repository**: no keys, tokens or `.env` files. This matters more when the repo is private and free secret scanning doesn't apply. The publishable key and project URL are public by design | `baseline.test.mjs` rule 4 |
| 14 | **Changes reach `main` only through PRs** with `check` green. Only the bot pushes directly | ruleset |
| 15 | **Workflows are read-only by default.** Writes are granted per job, never to PR runs. Actions are pinned to commit SHAs, and a dependency bot proposes updates. Environments are limited to `main` and use `deployment: false` | `workflows.test.mjs` |
| 16 | **Data from the web is untrusted input.** It goes only to a data branch, a gate validates it, and new link hosts are held for a person to look at | the gate, `runbooks/untrusted-data-pipeline.md` |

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
| 21 | **The baseline names its standard**: OWASP ASVS Level 2 and the OWASP Top 10 by default (NIST SP 800-53 or another where a customer or law requires it). The rules above are how this stack meets it | ADR-0001 |
| 22 | **Every ADR with security stakes has a threat model** in its Security section: the assets, entry points, trust boundaries and the mitigation for each threat | The ADR template, the security reviewer |
| 23 | **Findings have deadlines by severity**: Critical and High within 1 day, Medium within 7 days, Low by the next Release. An open Critical or High blocks Release | The risk register's Due column |
| 24 | **Accepting a risk is the owner's decision, and it expires**: High after 30 days, Medium after 90, Low after 180. Critical is never accepted. At expiry it is fixed or accepted again with a fresh reason | The risk register's Expires column |
| 25 | **Normalise input before judging it**: Unicode form, case, path segments (`..`, `%2e`), and digits outside ASCII. Prefer allowlists to denylists | Unit tests with hostile cases |
| 26 | **Attack your controls after they pass review.** Keep a list of hostile inputs for each control and rerun it whenever the control changes | A hostile-input test file per control; the diff-only review attacks security changes (the **independent-review** skill) |
| 27 | **Approvals live where untrusted writers can't reach**: code-host reviews, protected environments, or files only the owner can change. Never a file an agent or a pull request can write | Rulesets, environment protection |
| 28 | **Every dependency is a decision**: an ADR or a tech-stack entry with its licence, pinned, and upgraded in its own PR. Scan dependencies and secrets on every change where the stack has dependencies | A dependency bot, the tech-stack page |

### Data protection

| # | Rule | Enforced by |
|---|---|---|
| 29 | **Classify data before storing it**: public, internal, confidential or personal. A table or column holding personal or confidential data says so in its migration comment | review, `docs/architecture/database.md` |
| 30 | **Keep data only as long as needed**: each class has a retention period and a scheduled deletion (counting data: 13 months) | A scheduled job per table, named in the database page |
| 31 | **Encrypt in transit and at rest**: TLS only, the platform's encryption at rest, and field-level protection (hash or encrypt) for personal data where it's practical | review |
| 32 | **Production data never goes to staging or development.** Use generated or anonymised data | The staging runbook |
| 33 | **A backup is real only once restored**: automated backups plus a restore drill, at least every quarter, with the result recorded | A dated line in the risk register or runbook |

### Suppliers, secrets and real-world effects

| # | Rule | Enforced by |
|---|---|---|
| 34 | **A new outside supplier is assessed before first contact.** Any new data source, API or service gets a short written assessment (who runs it, what a request sends, what comes back, licence, cost, what it can do with our data) and the owner's approval **before** any account, key or request. A source assessment belongs in `docs/research/` | The assessment's file, linked from the PR that first calls the supplier |
| 35 | **Secrets never pass through chat.** A secret is generated where it's stored (inside the vault, rule 6), or the owner types it hidden into a local prompt or a vault form. It's never pasted into a conversation, a prompt or a log. A secret check covers the repository, its full history and everything published (data files, snapshots), and never prints what it finds | A secret-check command run before any push that touches settings or data handling |
| 36 | **An account with real-world effect is sandbox-only unless the owner decides otherwise in an ADR.** For money, orders, messages or anything else that can't be undone, only sandbox or test credentials are stored. The live address is refused in code, and a guard fails if it appears anywhere in code, settings or published data | A guard test that searches for the live address; the client refuses it at runtime |
| 37 | **Anything that acts on its own has a kill switch** that stops it, cancels what it has pending and survives a restart, in at most two deliberate steps by the owner, without a deploy | The ADR's Reliability section, and a drill against stand-ins before first use |

## The risk register (`docs/security/risk-register.md`)

- **Statuses:** *Open*, *Fixed* (in code, with evidence), *Mitigated* (the residual is stated), *Accepted* (with the reason and a compensating control), *Verify*, *Fixed (verified)* (a dashboard setting confirmed).
- **Columns:** ID (R-nn, never reused) | Risk | OWASP | Severity | Status | Due (rule 23) | Closed by | Date | Expires (accepted risks, rule 24) | Residual and notes.
- **Severity:** Critical, High, Medium, Low, Info. OWASP Top 10 (2021) or the API Top 10 (2023).
- **When you close a risk,** link the PR or migration, give the date and the residual, and add a test that would catch it coming back.
- Dated review reports in `docs/security/` are snapshots. The register is the one kept up to date.

## False positives

A guard test may fire on something legitimate, such as a string that looks like a key. **Fix the test's pattern or allowlist in the same PR, with a reason. Never skip the test.**
