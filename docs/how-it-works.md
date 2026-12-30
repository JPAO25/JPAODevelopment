# How it works: developing the playbook way

This guide is for a developer who wants to build and ship software the way this playbook does, with Claude doing most of the work and you making the decisions. It covers what you need, the one-time setup, the daily loop with the exact things to say, how the pieces fit, and how to make the playbook your own.

**Contents:** [The idea](#the-idea) · [Who does what](#who-does-what) · [The path to production](#the-path-to-production) · [What you need](#what-you-need) · [One-time setup](#one-time-setup) · [Start a project](#start-a-project) · [The daily loop](#the-daily-loop) · [How the pieces fit](#how-the-pieces-fit) · [What's checked for you](#whats-checked-for-you) · [Keeping projects current](#keeping-projects-current) · [Make it yours](#make-it-yours) · [Working well with Claude](#working-well-with-claude) · [Planning the work](#planning-the-work) · [Running a team of agents](#running-a-team-of-agents) · [When something goes wrong](#when-something-goes-wrong)

## The idea

Three ideas run through everything:

1. **You decide; Claude prepares.** Claude branches, builds, tests, writes the docs and opens draft pull requests. You merge, you press Release, and you say "go" before anything touches production.
2. **Rules are enforced by tests, not memory.** Every rule that can be checked is a test in `npm run check`: the security baseline, the design system, the docs, the workflows. A rule written only in a doc gets skipped; a failing test doesn't.
3. **Nothing reaches users without passing staging first.** Every merge deploys a private staging copy. Visitors see a change only when you press Release, and Release refuses unless staging passed its browser test, the two databases match, the risk register has no open Critical or High, and no dated check (a restore drill, say) is overdue.

## Who does what

| Who | Does | Never does |
|---|---|---|
| **You (the owner)** | Decide what gets built, merge pull requests, look at staging, press Release, approve anything that changes security, cost or the words users read about privacy | Nothing is off-limits to you. You're the only one who can run Release |
| **Claude** | Plans, writes code, tests and docs, opens draft PRs, applies migrations to **staging** after a merge, checks the live site, writes status notes, reports with evidence | Push `main` or `production`, touch production without your go-ahead, delete files without asking, change security posture on its own |
| **The bot** (a GitHub App you create) | Pushes the rebuilt page to `main`, and `production` when you release | Anything else. Its key lives only in a GitHub environment limited to `main` |
| **CI** (GitHub Actions) | Runs the same checks on every pull request, smoke-tests staging and production, checks health hourly | Deploy (Cloudflare deploys from git) or hold secrets on pull requests |

**What counts as a go-ahead:**

| You say or do | Claude may then |
|---|---|
| Merge a PR | Apply its migration to **staging**, and redeploy its functions to staging |
| "I'm releasing" | List what **production** still needs, and ask. Nothing is applied yet |
| "Yes" to that list | Apply those migrations and function deploys to **production**, before you press Release |
| Switch production access on | Do the steps you approved, and nothing else. Claude never switches it on, and access left on isn't an approval |
| "Go", "yes", "apply it" to a specific question | Do exactly that one thing |
| Nothing | Prepare, then ask in a separate paragraph: "Apply migration 012 to production?" |

## The path to production

```mermaid
flowchart LR
  idea["Idea or feedback"] --> big{"Hard to undo?"}
  big -- yes --> adr["ADR + independent<br/>reviews"] --> branch
  big -- no --> branch["Claude: branch,<br/>code + tests + docs"]
  branch --> check["npm run check<br/>locally"]
  check -- fails --> branch
  check --> pr["Draft PR → ready<br/>CI runs once"]
  pr --> merge["You merge<br/>staging deploys"]
  merge --> stg["Claude: staging steps<br/>migration, proved"]
  stg --> look["You look at staging"]
  look --> rel["You: Release<br/>smoke test + DB match"]
  rel --> prod["Production<br/>smoke + live check"]

  classDef you fill:#FAEEDA,stroke:#854F0B,color:#412402
  classDef claude fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef auto fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  class big,adr,merge,look,rel you
  class branch,check,pr,stg claude
  class prod auto
```

Amber steps are yours, purple steps are Claude's, and teal steps are automatic. The full picture, with every check and the nightly data line, is in [`code-to-production.html`](../adapters/stack/cloudflare-supabase/diagrams/code-to-production.html). Download it and open it in a browser.

## What you need

| Thing | Why | Cost |
|---|---|---|
| **Claude**, with skills and Claude Code sessions | Runs the skills and does the work | Your Claude plan |
| A **Claude Project** for the work | Keeps status notes between sessions: decisions, declined options, what's left | Included |
| **GitHub** account | Code, pull requests, Actions, rulesets | Free for public repos. Private repos pay for Actions minutes past the allowance, and the playbook's CI rules keep that low |
| **Cloudflare** account and a domain | Hosts the site (Workers static assets), staging behind Access, bot checks | Free plan; you pay for the domain |
| **Supabase** account | Postgres database, edge functions, Vault for secrets. One project for production, one for staging | Free plan |
| **Node 20+**, **git**, **Python 3** | The build, tests and scripts. No npm dependencies to install | Free |

Connecting the **GitHub**, **Supabase** and **Cloudflare** connectors in Claude lets it read your live setup and apply migrations through the connector. The workflow still works without them, but you'll do more by hand. Connect staging only. What can change production stays disconnected until you approve a job ([how](../adapters/stack/cloudflare-supabase/skills/apply-migration.md#production-access-the-owner-alone-approves-it)).

## One-time setup

1. **Add the skills to Claude** (with another agent, see `adapters/ai/generic/README.md`). Download the twenty-one `.skill` files from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest), [check them](../BOOTSTRAP.md#check-a-skill-file-before-you-add-it) and add each one in Claude's skills settings. Each is a zip holding the skill and its license.
2. **Keep a checkout of this repo**, or of your fork (see [Make it yours](#make-it-yours)). The scaffold and the drift check run from its stack adapter folder, `adapters/stack/cloudflare-supabase`.
3. **Create a Claude Project** for each product you build, and attach its repo. Claude reads and writes its status notes there (`claude/<topic>-status.md`).
4. **Decide your defaults** once: your GitHub owner name, your bot's name (`<project>-bot`), your time zone. The scaffold asks for them.

## Start a project

Say something like this:

> Start a new project called "Acme" at acme.app. My GitHub owner is my-name, the bot will be acme-bot. It's a site that lists local events.

The **new-project** skill loads. Claude asks for anything missing, then runs:

```sh
adapters/stack/cloudflare-supabase/new-project.sh ~/dev/acme "Acme" acme.app my-name acme-bot --description "A site that lists local events."
```

Within a few minutes you have a repository that already passes all its checks. It holds:
- `AGENTS.md` (the rules);
- the guard tests;
- the Check, Release, Smoke and Health workflows, and a nightly Dump for when the database plan has no backups of its own;
- the runbooks;
- a starter page;
- a first database migration;
- `.playbook.json`, which records the playbook version.

Then Claude takes you through the parts only you can do. The new-project skill lists them, field by field:

| When | You do (in dashboards) | Claude does |
|---|---|---|
| Day 1, GitHub | Create the repo, the bot app, the "Protect main" ruleset, and environments for secrets | Push the scaffold on a branch, open the first PR |
| Day 1, Supabase | Create the production and staging projects; approve the first production steps and switch access on for them | Apply and prove the first migration on staging, then on production once you approve, put a salt and a health token in Vault |
| Day 1, Cloudflare | Add the domain, connect Workers Builds for production and staging, put staging behind Access | Check the live site after every step |
| Day 2 | Switch production to build from the `production` branch, then press Release for v1.0.0 | Set up the release check and smoke test, and confirm the live site |

## The daily loop

What you say, which skill takes it, and what happens next:

| Situation | Say | Skill | Claude does | You do |
|---|---|---|---|---|
| A feature or fix | "Add a search box that filters by date." | project-playbook, code-review | Branch, code, tests, docs, a changelog line, `npm run check`, a code review by a separate session if it changes behaviour, then a draft PR marked ready when done | Review and merge |
| A database change | "Count how often people use the date filter." | project-playbook, then apply-migration | Writes the migration with grants and limits, and tests it locally. After your merge, applies it to staging and proves it | Merge |
| Something big or hard to undo | "Let's add user accounts. Write it up first." | adr-review, independent-review | An ADR, then separate SRE, developer, database, security, UI and (for a trading rule) financial reviews, each "go, with conditions" | Accept the ADR and answer "Needs you" |
| A decision's PR merged | "Close out ADR-0004." | close-out | Checks the definition of done, writes the check-by-hand list for anything the tests stand in for, updates the delivery record, and reports what's proven and what isn't | Run the checklist; Claude marks it Verified |
| Ready to ship | "I'm releasing." | release, apply-migration | Lists what production needs. After your yes, applies and proves those, then tells you it's ready | Say yes, switch production access on (off again afterwards), then Actions → Release → `release`, pick patch, minor or major |
| Something's broken | "The site's down" (or a health issue opens) | production-incident | Checks production first, then the smallest undo, recovery, and a same-day postmortem | Approve the undo |
| Docs feel stale, or a new playbook version is out | "Run a consistency sweep." | consistency-sweep | Fixes docs, diagrams and tests, checks ADRs against what's built, upgrades the playbook files, and opens a PR for each with what needs you | Merge and decide |
| Picking work back up | "Where are we on search?" | (the Project) | Reads the status note and the repo, then answers with the state and what's next | Carry on |

Claude ends every piece of work the same way: the result, the evidence, and a **Needs you** list of decisions only you can make. It doesn't recap its steps.

## How the pieces fit

The playbook itself has three layers:

1. **The universal core** (`core/`): the principles and standards, with no tool, vendor or AI platform named. `scripts/validate.py` fails if one creeps in.
2. **Skills with contracts** (`skills/`): each skill's `SKILL.md` is the procedure in plain words, and its `skill.json` is the contract: purpose, triggers, inputs, prerequisites, the context to load, outputs, validation, guardrails and risk tier, escalation, which skills it composes with, and which adapters supply its tool-specific steps.
3. **Adapters** (`adapters/`): how the core is carried out on one stack (`stack/cloudflare-supabase`), one CI system (`ci/github-actions`) or one AI platform (`ai/claude`, `ai/generic`).

A project then adds its own layer: `.playbook.json` names its version, profile, adapters and exceptions, and `AGENTS.md` holds its rules, with project-only rules in `## This project`. A project narrows or extends the layers above it but never edits their files, so upgrades merge cleanly.

An agent loads only what a task needs, in levels:

| Level | Loads |
|---|---|
| 0 Discovery | `index.json`: every skill, standard and adapter, one line each |
| 1 Governance | `core/principles.md` and the standards the skill's `context` names |
| 2 Execution | One skill's `skill.json` and `SKILL.md` |
| 3 Project | The project's `.playbook.json`, `AGENTS.md`, and the project files the skill names |
| 4 Implementation | The files the change touches and their direct dependents |

Each level has a size budget (`core/process/context-loading.md`), and `scripts/validate.py` fails a skill that outgrows it.

### Profiles

| Profile | For | What it adds |
|---|---|---|
| **Lightweight** | Prototypes, scripts, bots, internal tools | The check, pull requests, ADRs, an owner-only Release, proof after each migration |
| **Standard** (default) | Products with users or personal data | Staging before Release, the security guards, reviews, traceability, close-out, hourly health |
| **Advanced** | Agent teams, stated figures, security tooling | A RACI and review by path, an independent review of every merge, evidence for figures, cost per task |

Choose by the worst plausible failure, not by size, and pass it to the scaffold as `--profile`. An exception to any rule goes in `.playbook.json` with an owner, a reason and an expiry; the check fails once it expires. The details are in `core/process/adoption-profiles.md`.

The **checks** in every project enforce whatever can be enforced. Change the code in a way that breaks a rule, and the check says so in words that tell you the fix.

The skills are reference and procedure. The tests are the guardrails. The project's notes are the memory.

### What a contract looks like

The contract files are JSON, so the playbook needs no parser or package. The same contract is shown below in JSON and in YAML, which some people find easier to read; open either one. The fields are the same in both, and the schema is `schemas/skill.schema.json`.

<details>
<summary><b>A skill contract in JSON</b> (<code>skills/release/skill.json</code>, shortened)</summary>

```json
{
  "id": "release",
  "version": "2.0.0",
  "purpose": "Release a staged, smoke-tested commit to production with a version, a changelog section and a rollback ready",
  "triggers": ["the owner says he's releasing", "how to release or roll back", "a Release fails"],
  "inputs": { "required": ["the bump: patch, minor or major"], "optional": ["a specific commit", "rollback past an open High"] },
  "prerequisites": ["staging passed its smoke test for the commit", "every merged migration is on production"],
  "context": ["core/process/sop-versioning-and-changelog.md", "core/process/sdlc.md", "project:docs/runbooks/release.md"],
  "procedure": "SKILL.md",
  "outputs": ["production on the released commit", "tag vX.Y.Z and a release page", "the changelog stamped"],
  "validation": ["the production smoke test passed", "the live site answers with the product"],
  "guardrails": { "tier": "T3", "never": ["start the Release on the owner's behalf", "skip the database match"] },
  "escalation": ["the Release refuses", "the production smoke test fails"],
  "composition": { "after": ["apply-migration"], "before": ["production-incident"], "with": [] },
  "adapters": ["adapters/stack/cloudflare-supabase/skills/release.md", "adapters/ci/github-actions/README.md"]
}
```

</details>

<details>
<summary><b>The same contract in YAML</b></summary>

```yaml
id: release
version: 2.0.0
purpose: Release a staged, smoke-tested commit to production with a version, a changelog section and a rollback ready
triggers: ["the owner says he's releasing", "how to release or roll back", "a Release fails"]
inputs:
  required: ["the bump: patch, minor or major"]
  optional: ["a specific commit", "rollback past an open High"]
prerequisites: ["staging passed its smoke test for the commit", "every merged migration is on production"]
context: [core/process/sop-versioning-and-changelog.md, core/process/sdlc.md, "project:docs/runbooks/release.md"]
procedure: SKILL.md
outputs: ["production on the released commit", "tag vX.Y.Z and a release page", "the changelog stamped"]
validation: ["the production smoke test passed", "the live site answers with the product"]
guardrails:
  tier: T3
  never: ["start the Release on the owner's behalf", "skip the database match"]
escalation: ["the Release refuses", "the production smoke test fails"]
composition: {after: [apply-migration], before: [production-incident], with: []}
adapters: [adapters/stack/cloudflare-supabase/skills/release.md, adapters/ci/github-actions/README.md]
```

</details>

A project's record follows `schemas/project.schema.json`:

<details>
<summary><b>A project's <code>.playbook.json</code> in JSON</b> (shortened)</summary>

```json
{
  "playbook": "2.0.0",
  "scaffolded": "2026-12-06",
  "profile": "standard",
  "adapters": { "stack": "cloudflare-supabase", "ci": "github-actions", "ai": "claude" },
  "values": { "PROJECT": "Acme", "DOMAIN": "acme.app", "OWNER": "my-name", "BOT": "acme-bot" },
  "files": { "AGENTS.md": { "src": "AGENTS.md", "mode": "sync", "base": "<sha256>" } }
}
```

</details>

<details>
<summary><b>The same record in YAML</b></summary>

```yaml
playbook: 2.0.0
scaffolded: 2026-12-06
profile: standard
adapters: {stack: cloudflare-supabase, ci: github-actions, ai: claude}
values: {PROJECT: Acme, DOMAIN: acme.app, OWNER: my-name, BOT: acme-bot}
files:
  AGENTS.md: {src: AGENTS.md, mode: sync, base: "<sha256>"}
```

</details>

## What's checked for you

| On every `npm run check` and pull request | After a change goes live |
|---|---|
| **Security:** no function public by default; public ones limit each caller; no secrets in the repo; no trusting `x-forwarded-for` | **Migrations:** `md5` of each live function equals the repo's; grants; a rolled-back test |
| **Workflows:** read-only by default, actions pinned to SHAs, no secrets on PRs | **Release:** staging smoke test for that exact commit; staging and production schemas match |
| **Design:** brand colours only through tokens; light and dark complete; one copy of each component | **Production:** smoke test on every deploy; live addresses checked hourly |
| **Docs:** diagrams valid, links resolve, every workflow, function and job documented | |
| **Built files** match their sources; the changelog's shape; the playbook version recorded | |

The details are in [`validation.md`](../core/validation.md).

## Keeping projects current

When the playbook gets better, your projects can catch up without starting over. Each project's `.playbook.json` records which version it follows and which files came from the playbook. A consistency sweep, or you directly, runs:

```sh
node scripts/playbook-drift.mjs --playbook <your checkout>/adapters/stack/cloudflare-supabase           # what changed
node scripts/playbook-drift.mjs --playbook <your checkout>/adapters/stack/cloudflare-supabase --apply   # take the safe upgrades
```

What happens to each file:
- Files you never touched are upgraded.
- Files where you and the playbook changed different lines are merged.
- Only real conflicts are left for you, marked up for a hand merge.

The project's check may then name guards that aren't set up yet, each with how to do it. Set one up, or record an exception for up to 90 days.
- Files that are yours (`src/`, config, the docs index) are never touched.

The rules are in [`playbook-versions.md`](../core/process/playbook-versions.md).

## Make it yours

The playbook is opinionated, and you can change any opinion.

1. **Fork this repo.** Your fork becomes your playbook. Its Check workflow keeps it honest, and its Release workflow publishes your versions.
2. **Change the standards** in `core/`. Some examples:
   - your palette and fonts (`core/design/design-system-standard.md`, and the starter theme in `adapters/stack/cloudflare-supabase/templates/src/themes/default.css`);
   - your review roles;
   - your go-ahead words.
3. **Pick or add a stack.** Three stack adapters ship today: `cloudflare-supabase` (a static site, the default), `python-service` (an HTTP service on the Python standard library) and `agent-bot` (a scheduled bot). For another stack, copy the nearest one to a new folder under `adapters/stack/`, keep its `scaffold.mjs` and drift script identical (the validator checks),  set its `adapter.json` defaults, and change the files tied to each provider (paths inside the adapter):

   | To replace | Change |
   |---|---|
   | Cloudflare hosting | `templates/wrangler.jsonc`, the build commands in `skills/new-project.md`, the staging runbook, the smoke and health scripts' addresses |
   | Supabase | `templates/db/migrations/001_foundation.sql`, `templates/scripts/release-check.mjs`, the baseline test's patterns, `skills/apply-migration.md` |
   | GitHub Actions | `templates/github/workflows/`, `templates/tests/workflows.test.mjs`, and a new CI adapter under `adapters/ci/` |

4. **Add a rule the right way.** A rule for one project goes in that project's `AGENTS.md` `## This project` section. A rule for every project goes in the playbook, with a test if it can be checked, and then a new version.
5. **Release your version, once per batch of related work:**
   - each change's pull request adds its lines under `## Unreleased` in the changelog, and leaves `VERSION` alone;
   - when the batch is done, one release pull request bumps every `VERSION` file (project-playbook, new-project and each stack adapter) and turns `## Unreleased` into the version's section, with what projects must do after upgrading;
   - merge it, then run **Actions → Release**.

   [`AGENTS.md`](../AGENTS.md) has the full rules.

## Working well with Claude

These habits make the difference:

- **Say what you want and why, in a sentence.** Claude asks if something important is missing, and otherwise starts.
- **Let it work in drafts.** Claude runs the checks locally before pushing, opens the PR as a draft, and marks it ready when done. CI runs once, which keeps Actions minutes down.
- **Read the "What's left" block.** Every report that leaves anything open ends with it: **Needs you** (the only decisions waiting on you), **Waiting on you** (steps only you can do), **Left on the build** (grouped by what blocks it) and the **Parking lot**. It's drawn from the project's GitHub Issues, which hold all work in progress and close only on evidence ([`work-tracking.md`](../core/process/work-tracking.md)).
- **Decide in the chat; Claude records it.** A decision you give in the session goes into the project's decision log and onto its issue the same turn.
- **Turn options down out loud.** "No, don't move the checks to Cloudflare." Claude records declined options in the docs and the Project's notes, and doesn't propose them again.
- **Say "I'm releasing"** before you press Release, then yes to the list, so production migrations go first.
- **Check production first** when anything looks wrong. Claude does this after every live change, because staging often shares production's account.
- **Keep the Project attached.** Its notes let a new session pick up where the last one stopped.

## Planning the work

Before the first feature, write a one-page **charter** with Claude: the problem, who it's for, success in numbers, what's out of scope, and the constraints. Then each feature becomes a **requirement** with numbered acceptance criteria, and each criterion names its proof: a test, a check by hand, or a review. A requirement is Done only when every criterion has passing evidence on `main`, so status can't drift. The templates are in every project's `docs/templates/`, and the rules are in [`requirements-and-traceability.md`](../core/process/requirements-and-traceability.md).

Start with a tiny feature that goes all the way to production. It proves the whole path before real work depends on it.

**If your product states numbers people act on** (a probability, a forecast, a score), the code passing its tests doesn't make the number right. Each test is planned and committed before anything is computed, run once, and reproduced by a separate reviewer; every figure is shown with its evidence; and a number in force changes only by triggers set in advance. The rules are in [`evidence-and-claims.md`](../core/process/evidence-and-claims.md), and test data is handled as [`test-datasets.md`](../core/runbooks/test-datasets.md) says.

## Running a team of agents

One Claude session doing the work is the default. When several agents work as a team (a planner, analysts, builders and reviewers, each a separate run), every rule here still holds, and [`agent-teams.md`](../core/process/agent-teams.md) adds the rest:
- roles as agents, with guardrails in code rather than in their prompts;
- one shared brief per feature, and handoffs that point to it and are bound to a commit;
- context kept small, because cost follows what each agent re-reads;
- one headline number: cost per accepted task.

## When something goes wrong

| Problem | What to do |
|---|---|
| A skill didn't load | Name it: "Use the release skill." Make sure it's added in Claude's skills settings |
| Claude can't create a tag, a release or a repo setting | Some Claude sessions can't write those through GitHub's API. Use the Release workflow for versions, and your browser (Claude can drive it) for settings |
| GitHub asks for your 2FA code | Only you can type it. Bring up the browser pane, enter it, and Claude carries on |
| `npm run check` fails | Read the message: each guard says what's wrong and how to fix it. Don't skip the test; fix the code, or the test's allowlist with a reason |
| Release refuses | It lists why: staging untested, databases differ, an open Critical or High in the risk register, or an overdue dated check. The release skill has a table of every message and its fix |
| An upgrade conflicts | `--merge <file>`, resolve the markers keeping both intents, then `--accept <file>` |
| The site is down | Say so. The production-incident skill starts with the live-site check and the smallest undo |
