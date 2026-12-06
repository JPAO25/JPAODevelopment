# JPAODevelopment

How I take an idea to a tested, production-ready product, written down so other developers can work the same way. It's a **project playbook**: eight Claude skills, versioned together (**v1.3.0**), plus a scaffold that gives every new project the same rules, checks and path to production from day one.

**New here? Read [How it works](docs/how-it-works.md).** It covers what you need, the one-time setup, what to say to Claude for each kind of work, and how to make the playbook your own.

## In one minute

- **You decide; Claude does the work.** Claude branches, codes, tests, documents and opens pull requests. You merge, look at staging, and press Release.
- **Rules are tests.** Security, design system, docs and CI rules are checked by `npm run check` on every change.
- **Staging before users.** Every merge deploys a private staging copy. Release refuses unless staging passed its browser test and the databases match.
- **Merged isn't proven.** A decision that depends on an outside system is Verified only when its check by hand passes, and each project's delivery record shows which decisions are proven.
- **Every change has a reason on file.** A one-page charter, requirements with checkable acceptance criteria, and status computed from evidence, never set by hand.
- **Fail loud inside, fail safe outside.** Errors aren't swallowed, stalls are detected, and a check that didn't run never counts as passed.
- **Works for one owner or a team of agents.** The same rules hold; the agent-team standard adds roles, handoff contracts, and context and cost control.
- **Projects stay current.** Each project records its playbook version, and a consistency sweep upgrades it, merging around your own changes.

```mermaid
flowchart LR
  idea["Idea"] --> code["Claude: branch,<br/>code, tests, docs"] --> pr["Draft PR<br/>checks pass"] --> merge["You merge<br/>→ staging"] --> rel["You: Release<br/>→ production"]
  classDef you fill:#FAEEDA,stroke:#854F0B,color:#412402
  classDef claude fill:#EEEDFE,stroke:#534AB7,color:#26215C
  class merge,rel you
  class idea,code,pr claude
```

## Quick start

1. **Get the skills:** download the `.skill` files from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest) and add them in Claude's skills settings.
2. **Start a project:** ask Claude to *"start a new project called Acme at acme.app"*, or run it yourself:
   ```sh
   git clone https://github.com/JPAO25/JPAODevelopment
   JPAODevelopment/skills/new-project/new-project.sh ~/dev/acme "Acme" acme.app <github-owner> acme-bot
   ```
   The new repo passes all its checks straight away. Then follow the new-project skill's day 1 and day 2 steps for GitHub, Supabase and Cloudflare.
3. **Work:** describe what you want built. Claude opens draft PRs, you merge, and say *"I'm releasing"* when it's time to ship.

## The skills

| Skill | Loads when | What it does |
|---|---|---|
| [`project-playbook`](skills/project-playbook/) | Any change in a repo that follows the playbook | The standards: principles, delivery path, go-aheads, requirements and traceability, security baseline, fail-loud operations, design system, validation, docs, CI cost, scaling and measurement, agent teams, communication, tech stack |
| [`new-project`](skills/new-project/) | Starting a new project | Scaffolds the repo and takes it to its first Release |
| [`apply-migration`](skills/apply-migration/) | A migration merged, or "I'm releasing" | Applies and proves a migration on staging or production |
| [`release`](skills/release/) | Releasing, versions, rolling back | The owner-only Release, semantic versions, the changelog, rollback |
| [`production-incident`](skills/production-incident/) | Production is down or wrong | Live-site check first, smallest undo, recovery, postmortem |
| [`consistency-sweep`](skills/consistency-sweep/) | Docs drift, or a new playbook version | Docs, diagrams and tests against reality, plus the playbook upgrade, in one PR |
| [`independent-review`](skills/independent-review/) | Before building anything big, and before a PR is marked ready | SRE, developer, database, security and UI/UX reviews of a design; a diff-only review of a pull request |
| [`close-out`](skills/close-out/) | After a decision's PR merges | Definition of done, the check by hand against real outside systems, the delivery record: Implemented vs Verified |

**The stack it assumes:** a static site on Cloudflare Workers, Supabase (Postgres, edge functions, Vault), GitHub Actions, and Node 20+ with no npm dependencies. [Make it yours](docs/how-it-works.md#make-it-yours) shows which files to change for a different stack.

## In this repository

| Path | What it is |
|---|---|
| [`docs/how-it-works.md`](docs/how-it-works.md) | The guide for developers adopting the playbook |
| [`skills/`](skills/) | The eight skills. Changelog: [`skills/project-playbook/CHANGELOG.md`](skills/project-playbook/CHANGELOG.md) |
| [`skills/project-playbook/diagrams/code-to-production.html`](skills/project-playbook/diagrams/code-to-production.html) | The full picture of how code reaches production (download and open in a browser) |
| [`scripts/selftest.sh`](scripts/selftest.sh) | The playbook's own check: versions, links, a fresh scaffold passing its checks |
| [`scripts/package.sh`](scripts/package.sh) | Builds the `.skill` files into `dist/` |
| [`AGENTS.md`](AGENTS.md) | Rules for changing the playbook (for people and for Claude) |

## Changing the playbook

Fork it to make it yours, or suggest changes here (see [`CONTRIBUTING.md`](CONTRIBUTING.md)).
- **Making a version:** bump `VERSION` in both `project-playbook` and `new-project`, and add a `CHANGELOG.md` section saying what projects must do after upgrading.
- **Checking it:** run `./scripts/selftest.sh`.
- **Publishing it:** after the merge, the owner runs **Actions → Release**.

Report security problems privately: [`SECURITY.md`](SECURITY.md).

## License

[MIT](LICENSE) © 2026 JPAO25. Projects you scaffold with new-project are yours to license as you like.
