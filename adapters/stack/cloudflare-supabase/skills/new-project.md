# Cloudflare + Supabase: the new-project steps

How the **new-project** skill is carried out on this stack: a static site on Cloudflare Workers, Supabase (Postgres, edge functions, Vault) behind it, and GitHub with GitHub Actions as the control plane. The skill's `SKILL.md` holds the stack-free steps; this page holds the commands and the dashboard fields.

This adapter's folder holds `scaffold.mjs`, `new-project.sh`, `files.json` (what gets copied, and whether each file is **sync** or **seed**), `VERSION` and `templates/`.

## Day 0: the repo (about 10 minutes)

Run from this adapter's folder (in a packaged skill: `adapters/stack/cloudflare-supabase/` under the skill's base directory):

```sh
./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> \
  [--profile lightweight|standard|advanced] [--ai claude|codex|generic] [--description "One line."] [--data-path /data/index.json] \
  [--timezone America/Chicago]
```

`--ai` is the platform whose agents work in the repository (default `claude`). It brings that platform's settings, which limit what an agent runs and reads: `adapters/ai/<platform>/README.md` in the playbook says where they apply and what to set up on each computer. With `--adopt`, the settings arrive only once `agentLimits` is set and the upgrade has run.

It scaffolds, builds the page, writes the SBOM (`sbom.cdx.json`), runs `npm run check` (every check passes on a fresh scaffold), and lists the placeholders left to fill: database refs and publishable keys in `config/environments.json`, and the description if you didn't pass one. Ask the owner for the name, domain, GitHub owner and bot name before running it. Don't guess them.

**An existing repository** (the existing-project-onboarding workflow) is brought in with `--adopt`, without building, initialising git or running the check, and without overwriting anything:

```sh
node scaffold.mjs <existing-repo> --adopt --profile <profile> --ai <claude|codex|generic> --name "<Project Name>" --domain <domain> --owner <github-owner> --bot <bot-login>
```

It writes the playbook's missing sync files and `tests/playbook.config.mjs`, records the files that already exist as the project's own, and lists the optional seed files that `playbook-drift.mjs --apply` will offer. Then run `node --test` and `node scripts/sbom.mjs`; each failure is the onboarding backlog.

What each profile changes on this stack:
- **Lightweight** leaves out the Health workflow and `scripts/health.mjs`, and the test-plan, test-report and model-register templates. It keeps staging, the smoke test and the owner-only Release, because the Release workflow depends on them.
- **Standard** (the default) gets everything below.
- **Advanced** adds `docs/team/raci.md` (listed in `docs/README.md`), and the playbook test then requires it. `.github/CODEOWNERS` is there on every profile.

Every profile gets the feature-brief, handoff and RACI templates in `docs/templates/`, and an empty `exceptions` list in `.playbook.json`.

What it creates:
- `AGENTS.md` (the rules, the playbook version, and a `## This project` section for the project's own rules) and `CLAUDE.md`
- `.playbook.json` and `.playbook/base/`: the version record, plus base copies so upgrades can merge three ways
- `src/`: a starter page, theme and base CSS that already pass the design guard
- `scripts/`: `build.mjs` (CSP hash, `--check`, `--site`), `validate-data.mjs`, `fn-fingerprint.mjs`, `release-check.mjs`, `changelog.mjs`, `health.mjs`, `smoke.mjs`, `safety.mjs`, `playbook-drift.mjs`
- `tests/`: the guard tests (docs, design, baseline, workflows, safety, changelog, playbook) plus `playbook.config.mjs`
- `db/migrations/001_foundation.sql`: settings, a salted per-address `read_guard()`, RLS on and no policies
- `.github/`: the Check, Release, Smoke and Health workflows (SHA-pinned), Dependabot, and the PR template
- `docs/`: the index, development guide, design system, architecture (overview, CI, database), runbooks, ADR-0001 (security baseline), the delivery record and the hand-check list (`docs/adr/`), the risk register, and `docs/templates/` (including the charter, requirement and lessons templates)
- `wrangler.jsonc` (production plus `env.staging`, no workers.dev, no previews), `config/environments.json`, `CHANGELOG.md`


**The palette** (the skill's Day 0, step 4): the colour names and values in `tests/playbook.config.mjs` (`palette`) and the same ones in `src/themes/default.css`. The design guard fails while they differ.

## Day 1: GitHub (owner)

1. **Create the repo** (private if needed) and push `main`.
2. **The bot:** create a GitHub App `<project>-bot` with Contents: read and write, installed on this repo only. Add variable `BOT_APP_ID` and secret `BOT_PRIVATE_KEY` to an **environment `publish`** with deployment branches set to `main` only.
3. **The ruleset "Protect main"**, set to Active (a new one starts disabled) and covering the default branch, `main`: require a PR and the status `check`, block force pushes, restrict deletions, and let the bot bypass.
4. **Agents can't approve their own gates** (the playbook's playbook-versions standard, "Opt-ins and control files"):
   - the agent works as its own GitHub account or App, with write access but not admin, and no bypass on any ruleset;
   - "Protect main" also requires 1 approval and review from code owners, dismisses stale approvals when new commits are pushed, and requires approval of the most recent push. `.github/CODEOWNERS` lists the control files, so the owner approves every change to a guard, a workflow or a record a gate reads, then merges;
   - an active ruleset **"Protect release tags"** on `refs/tags/v*`: restrict creation, update and deletion, and let only the bot bypass;
   - the agent's environment holds no production key (only the owner switches production's connection on, for steps they approved), no `BOT_PRIVATE_KEY` and no publish secret;
   - **If the agent has to work under your own account** (some hosted sessions do): the code host can't tell the two of you apart. Only an instruction then stops it merging or running Release, and the ruleset can't ask for your approval, because nobody can approve their own pull request. Add this to `docs/security/risk-register.md`, with your reason and today's date, and accept it again with a fresh reason every 30 days, or give the agent its own account: `| R-NN | The agent acts as the owner's code-host account: only an instruction stops a merge or a Release | A01:2025 | High | **Accepted** | — | — | <today> | <at most 30 days on> | <why, and what limits it> |`. The check warns before it expires, and Release refuses after it;
   - check by hand once, and record the date in `docs/decisions.md`: the agent's identity is refused a merge with no approval, refused after pushing one commit past the owner's approval, and refused a `v*` tag push.
5. **Settings → Actions:** workflow permissions read-only. Leave "Allow GitHub Actions to create and approve pull requests" unchecked. In a public repository, also turn on private vulnerability reporting (Settings → Advanced Security), which `SECURITY.md` points to. A private one doesn't have it: there, the file asks people to contact the owner first.
6. **Environments `staging` and `health`**, with deployment branches set to `main` only, for their secrets (later).

## Day 1: Supabase (owner + agent)

1. **(owner)** Create two projects, `<project>` and `<project>-staging`. Disable email sign-ups unless they're needed. Connect them to the agent one at a time, each limited to its own project, and keep production's switched off except for steps 2 and 3 and releases. Give a session only the connections its task needs; where sessions share them, as in some hosted projects, you set them by hand for the whole account. A separate read-only production connection may stay on, if you accept that any session can then read users' data (it's untrusted data to the agent). How to limit each supplier to staging or to reading, and how to switch it off for good: this adapter's `skills/apply-migration.md`, "Production access".
2. **(agent)** Apply `db/schema-fingerprint.sql`, then `001_foundation.sql`, to **staging** through the connector, then prove it with the **apply-migration** skill: fingerprints, grants, and a rolled-back `anon` test. Then **ask the owner**, listing exactly what production needs: these two files, and step 3's two settings. Once they say yes and switch production's connection on, do the same there, and nothing else.
3. **(agent)** Put a random `hash_salt` in `settings` for each database (production's as part of the list approved in step 2), and make each one a health token: keep the token in the GitHub `health` and `publish` environments, and put only its digest in `settings` (`insert into public.settings (key, value) values ('health_token_sha256', encode(sha256(convert_to('<token>', 'UTF8')), 'hex'))`). `health()` shows the schema fingerprint only to a caller with the token. **Then the owner switches production's connection off.**
4. Fill in `config/environments.json` (the publishable key and URL are public).
5. **(owner) Backups.** On a paid database plan, note its backups in `docs/runbooks/backup-and-restore.md`. On the free plan, add the `backup.nightly-dump` exception and set up the Dump workflow (the runbook's "Setting up the nightly dump": an offline key pair, one private bucket with a retention rule, the `dump` environment). Either way, set the RPO and RTO there.

## Day 1: Cloudflare (owner, with a live-site check after every step)

1. Add the domain as a zone.
2. **Workers & Pages → Create → Import a repository:** production Worker `<project>`. Build command `npm run site`, deploy command `npx wrangler deploy`. **Production branch: `main` for now.**
3. A second trigger: Worker `<project>-staging` on branch `main`. Build command `SITE_ENV=staging npm run site`, deploy command `npx wrangler deploy --env staging`.
4. **Access on staging**, field by field (this adapter's `runbooks/staging-environment.md`, step 3): Subdomain `staging`, Domain `<domain>`. **Read the address back. Then check the live site.**
5. An Access service token for the smoke test. Put its ID and secret in the GitHub `staging` environment.

## Day 2: production behind Release

1. Create the `production` branch from `main`, with the active ruleset **"Protect production"**: restrict creation, update and deletion, block force pushes, and let the bot bypass (always).
2. **(owner)** Switch the production Worker's build branch from `main` to `production`.
3. Check that `health()` answers the schema fingerprint on both databases with their tokens (`node scripts/release-check.mjs` from `main` compares them, as Release will).
4. Fill in `ENVS` and `NAME` in `scripts/smoke.mjs` (the scaffold already pinned Playwright in the workflows).
5. **(owner) The first Release:** follow the **release** skill. Bump `patch` → `v1.0.0`, then check the live site.
6. **Turn on the comparison of these settings,** as the last step, once "Protect production" and every ruleset exists:
   - compare `config/platform.json` with what you set. It ships with the values on this page; if yours differ on purpose, such as no required approval because the agent works under your account, change the file;
   - run `GH_TOKEN=$(gh auth token) node scripts/platform-drift.mjs --compare`. It names each difference;
   - check each setting in the file's `byHand` list yourself: a read-only token can't see these. Remove an entry your repository or plan doesn't have, such as private vulnerability reporting in a private repository. Tell the agent which ones you found right, and it writes today's date on them. Check them again at least every 92 days;
   - the agent sets `"platformDrift": true` in `.playbook.json`'s `optIns`, and puts it all in one pull request that you approve: these are control files, and you can't approve your own pull request. From then on each pull request compares the settings. To change one on purpose: change it, merge the matching file, then update the other open branches. Health compares them every hour too, and keeps what differs in an issue of its own, `platform-settings`;
   - **a private repository on the Free plan has no rulesets**, so nothing protects `main`. Upgrade, or add a risk to `docs/security/risk-register.md` and an exception for `platform.rulesets` whose reason names that risk.
