---
name: new-project
description: "Initialize a repository with protections before choosing a stack, or scaffold a new project the playbook's way, with guard tests, workflows, runbooks, staging and an owner-only Release, from a stack adapter's templates, and take it from an empty folder to its first Release. Use when starting any new project or repo. An existing repository is assessed first (assess-codebase)."
---

# New project

**Choose the route first. The two kinds of project record can't be converted into each other later.**

| Situation | Route |
|---|---|
| A new application, and a stack adapter fits | "Scaffold an application" below |
| An existing repository whose own stack has an adapter | Assess it first (the **assess-codebase** skill), then the adapter's scaffold with `--adopt`: it writes only the files that are missing. Never use another stack's adapter: it adds checks and jobs that don't fit |
| Anything else: no adapter fits, or only protections are wanted | "Initialize protections only" |

## Initialize protections only

When asked to initialize a repository, use the portable procedure in `BOOTSTRAP.md`. Use the existing target and optional description. No platform account, domain, bot or application choice is required. Inspect without executing project code. State which facts are observed, which the owner declared and which remain uncertain. Explain the recommended profile, show each proposed change and ask the owner to approve the exact plan. Treat any correction as a request for a new preview.

Apply only approved local changes. Show installation and release readiness separately. External settings need separate authorization and read-back. Stop here unless the owner also requested application scaffolding. A project with a prior record keeps its own upgrade route.

## Scaffold an application

The remaining steps apply to a fresh application scaffold. Never run a second scaffold over initialized files.

Creates a repository that follows the playbook from day one: the rules (`AGENTS.md`), the guard tests, the workflows, the runbooks, a starter page and a first migration. It also writes `.playbook.json`, which records the playbook version, the profile, the adapters and every file it copied, so the **consistency-sweep** skill can find drift and upgrade the project later.

The scaffold, its templates and the setup steps for each platform belong to a **stack adapter**: `adapters/stack/<stack>/` (in a packaged skill, under this skill's base directory). That folder holds the scaffold script, `files.json` (what gets copied, and whether each file is **sync**, owned by the playbook and upgraded later, or **seed**, copied once and then the project's own), `VERSION`, `templates/`, and `skills/new-project.md` with the exact commands and dashboard fields. The standards behind the templates are in the **project-playbook** skill.

## Day 0: the repo

1. **Choose the stack adapter, the profile and the AI adapter** with the owner. The AI adapter (`adapters/ai/<platform>/`) is the platform whose agents will work in the repository. It brings the settings that limit them; its `README.md` says where they hold and where they don't. Each stack adapter's `tech-stack.md` says what it builds and what it suits; the profiles (Lightweight, Standard, Advanced) are in `core/process/adoption-profiles.md`. Choose by the worst plausible failure, not by size; Standard is the default. Ask the owner for the values the adapter's scaffold needs (name, domain, code-host owner, bot name). Don't guess them.
2. **Run the adapter's scaffold** with `--profile` and `--ai`, as its `skills/new-project.md` shows. It copies the templates, fills in the values, builds, and runs the check; every check passes on a fresh scaffold. It then lists the placeholders left to fill.
3. **Turn the agent's limits on where agents will work.** The owner does each computer's and hosted environment's part, as the AI adapter's `README.md` shows. Then open a new session in the project, try the probe where that page has one, and carry on there. Where there's no probe, or nobody tried it, report the limits as untried. They catch mistakes; they aren't a security boundary.
4. **Fill in the placeholders** in the project's own files. Leave alone any it lists under `.playbook/`, `docs/templates/` or `tests/`: those are the playbook's, and editing the copies in `.playbook/` spoils later upgrades.
5. **Set the palette**, if the stack has pages, where the adapter's page says.
6. **Write the one-page charter with the owner:** copy `docs/templates/charter.md` to `docs/charter.md` and list it in `docs/README.md` (the docs guard requires it). The first requirement, `docs/requirements/REQ-001-<slug>.md` from `docs/templates/requirement.md`, is a tiny feature that goes all the way to the first Release, so the whole path is proved before real work starts.
7. **Run the check, then commit.**

Edit **seed** files freely: they're the project's. Change **sync** files (guards, workflows, runbooks, `AGENTS.md`) only when the project truly differs. Put project-only rules in `AGENTS.md`'s `## This project` section, so upgrades merge cleanly.

## Day 1: the platforms (owner, with the agent)

Follow the adapter's Day 1 steps in order. Not every stack has every part: do the ones its page has, and don't invent the rest. They set up:
1. **The code host:** the repository, a bot identity limited to pushing `main` and `production`, a rule that `main` takes changes only through a pull request with the check passing, read-only CI by default, and protected environments for secrets.
2. **The database:** a production and a staging database. The agent applies and proves the first migration on staging with the **apply-migration** skill, and sets its salt and health token. Then it asks the owner with the exact list for production, and does only that once they say yes and switch access on.
3. **Hosting:** production and staging sites built from the repository, staging behind an access gate, and a token the smoke test can use to pass that gate. **Check the live site after every step.**

## Day 2: production behind Release

If the adapter has Day 2 steps, follow them. They put production behind a protected `production` branch that only the bot may push, switch the production site to build from it, add the schema fingerprint the Release compares, and finish the smoke test. Then the owner makes **the first Release** with the **release** skill: bump `patch` to `v1.0.0`, then check the live site.

## Ongoing

- Every change takes the path in the project-playbook skill (`core/process/sdlc.md`).
- Write an ADR for anything hard to undo, with independent reviews for anything big.
- Before marking a pull request ready that changes behaviour, security, data or a workflow: the **code-review** skill.
- After a decision's pull request merges: the **close-out** skill (definition of done, the check by hand, the delivery record).
- Before each busy season: a security review against the baseline, then update the risk register.
- After any change that moved a part, and when a new playbook version is out: the **consistency-sweep** skill (it also upgrades the playbook files).
- If the project has scheduled AI or scraping work: the project-playbook skill's untrusted-data-pipeline runbook.
