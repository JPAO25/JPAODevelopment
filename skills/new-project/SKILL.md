---
name: new-project
description: Scaffold a new project the playbook's way (static site on Cloudflare, Supabase, GitHub guards, staging and Release) and take it from an empty folder to its first Release. Use when starting any new project or repo.
---

# New project

Creates a repository that follows the project playbook from day one: the rules (`AGENTS.md`), the guard tests, the workflows, the runbooks, a starter page and a first migration. It also writes `.playbook.json`, which records the playbook version and every file it copied, so `consistency-sweep` can find drift and upgrade the project later.

This skill's folder holds `scaffold.mjs`, `new-project.sh`, `files.json` (what gets copied, and whether each file is **sync**, owned by the playbook and upgraded later, or **seed**, copied once and then the project's own), `VERSION` and `templates/`. The standards behind the templates are in the **project-playbook** skill.

## Day 0: the repo (about 10 minutes)

Run from this skill's folder (it's named as this skill's base directory when the skill loads):

```sh
./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> \
  [--description "One line."] [--data-path /data/index.json] [--timezone America/Chicago] [--playwright 1.65.2]
```

It scaffolds, builds the page, runs `npm run check` (every check passes on a fresh scaffold), and lists the placeholders left to fill: database refs and publishable keys in `config/environments.json`, and the description if you didn't pass one. Ask the owner for the name, domain, GitHub owner and bot name before running it. Don't guess them.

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

Then:
1. Fill in the placeholders.
2. Set the palette in `src/themes/default.css` **and** in `tests/playbook.config.mjs` (`palette`).
3. Write the one-page charter with the owner: copy `docs/templates/charter.md` to `docs/charter.md` and list it in `docs/README.md` (the docs guard requires it). The first requirement, `docs/requirements/REQ-001-<slug>.md` from `docs/templates/requirement.md`, is a tiny feature that goes all the way to the first Release, so the whole path is proved before real work starts.
4. Run `npm run check`, then commit.

Edit **seed** files freely: they're the project's. Change **sync** files (guards, workflows, runbooks, `AGENTS.md`) only when the project truly differs. Put project-only rules in `AGENTS.md`'s `## This project` section, so upgrades merge cleanly.

## Day 1: GitHub (owner)

1. **Create the repo** (private if needed) and push `main`.
2. **The bot:** create a GitHub App `<project>-bot` with Contents: read and write, installed on this repo only. Add variable `BOT_APP_ID` and secret `BOT_PRIVATE_KEY` to an **environment `publish`** with deployment branches set to `main` only.
3. **The ruleset "Protect main":** require a PR and the status `check`, block force pushes, and let the bot bypass.
4. **Settings → Actions:** workflow permissions read-only. Leave "Allow GitHub Actions to create and approve pull requests" unchecked.
5. **Environments `staging` and `health`**, with deployment branches set to `main` only, for their secrets (later).

## Day 1: Supabase (owner + agent)

1. **(owner)** Create two projects, `<project>` and `<project>-staging`. Disable email sign-ups unless they're needed.
2. **(agent)** Apply `001_foundation.sql` to both through the connector, then prove it with the **apply-migration** skill: fingerprints, grants, and a rolled-back `anon` test.
3. **(agent)** Put a random `hash_salt` in `settings`, and a `health_token` in **Vault**, for each database.
4. Fill in `config/environments.json` (the publishable key and URL are public).

## Day 1: Cloudflare (owner, with a live-site check after every step)

1. Add the domain as a zone.
2. **Workers & Pages → Create → Import a repository:** production Worker `<project>`. Build command `npm run site`, deploy command `npx wrangler deploy`. **Production branch: `main` for now.**
3. A second trigger: Worker `<project>-staging` on branch `main`. Build command `SL_ENV=staging npm run site`, deploy command `npx wrangler deploy --env staging`.
4. **Access on staging**, field by field (the project-playbook skill's staging runbook, step 3): Subdomain `staging`, Domain `<domain>`. **Read the address back. Then check the live site.**
5. An Access service token for the smoke test. Put its ID and secret in the GitHub `staging` environment.

## Day 2: production behind Release

1. Create the `production` branch from `main`, with the ruleset **"Protect production"**: restrict creation, update and deletion, block force pushes, and let the bot bypass (always).
2. **(owner)** Switch the production Worker's build branch from `main` to `production`.
3. Add a schema-fingerprint migration (`release-check.mjs` explains the function), apply it to both databases, and put each database's health token in `publish` and `health`.
4. Fill in `ENVS` and `NAME` in `scripts/smoke.mjs` (the scaffold already pinned Playwright in the workflows).
5. **(owner) The first Release:** follow the **release** skill. Bump `patch` → `v1.0.0`, then check the live site.

## Ongoing

- Every change takes the path in the project-playbook skill (`process/sdlc.md`).
- Write an ADR for anything hard to undo, with independent reviews for anything big.
- Before marking a pull request ready that changes behaviour, security, data or a workflow: the **independent-review** skill's diff-only review.
- After a decision's pull request merges: the **close-out** skill (definition of done, the check by hand, the delivery record).
- Before each busy season: a security review against the baseline, then update the risk register.
- After any change that moved a part, and when a new playbook version is out: the **consistency-sweep** skill (it also upgrades the playbook files).
- If the project has scheduled AI or scraping work: the project-playbook skill's untrusted-data-pipeline runbook.

## Making a new playbook version (for whoever maintains these skills)

1. Change the templates. If a file is added or removed, update `files.json` (`sync` for playbook-owned files, `seed` for copy-once files).
2. Bump `VERSION` here **and** in the project-playbook skill: **major** when projects must change something by hand, **minor** for new templates, guards or runbooks, **patch** for wording. Add a section to project-playbook's `CHANGELOG.md` that says what each project must do after upgrading (for example: "add the new runbook to `docs/README.md`").
3. Scaffold a fresh project and run `npm run check`. Then upgrade a project scaffolded from the previous version (`node scripts/playbook-drift.mjs --playbook <this folder> --apply`) and run its checks.
