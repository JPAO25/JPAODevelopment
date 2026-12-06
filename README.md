# JPAODevelopment

My skills, and how I develop: from brainstormed ideas to proven, testable, user-feedback-based solutions, from development to production. The playbook is a family of Claude skills, versioned together (**v1.0.0**), that any project can adopt and stay current with.

## The skills

| Skill | Loads when | Holds |
|---|---|---|
| [`project-playbook`](skills/project-playbook/) | Any change in a repo that follows the playbook; questions about how work is done | The standards: delivery path, go-aheads, security baseline, design system, validation, docs, CI cost, communication, tech stack. Also the playbook's `VERSION` and [`CHANGELOG.md`](skills/project-playbook/CHANGELOG.md) |
| [`new-project`](skills/new-project/) | Starting a new project or repo | The scaffold: `new-project.sh`, `scaffold.mjs`, `files.json`, `templates/`. Takes a project from an empty folder to its first Release |
| [`apply-migration`](skills/apply-migration/) | A migration PR merged (staging), or "I'm releasing" (production) | Apply, prove (md5 against the repo, grants, rolled-back test), record |
| [`release`](skills/release/) | Releasing, versions, rolling back, a failed Release | The owner-only Release, semantic versions, the changelog, rollback |
| [`production-incident`](skills/production-incident/) | Production down or wrong, an alert, a security worry | Live-site check first, smallest undo, recovery, postmortem |
| [`consistency-sweep`](skills/consistency-sweep/) | A sweep, or a new playbook version | Docs, diagrams and tests against reality, and **playbook drift**: upgrades a project in one PR |
| [`independent-review`](skills/independent-review/) | Before building anything big or hard to undo | SRE, developer, database, security and UI/UX reviews with a go / go-with-conditions verdict |

How code reaches production: [`skills/project-playbook/diagrams/code-to-production.html`](skills/project-playbook/diagrams/code-to-production.html) (open it in a browser), or the Mermaid copy, [`code-to-production.mmd`](skills/project-playbook/diagrams/code-to-production.mmd).

## Using them

- **As Claude skills:** download the `.skill` files from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest), or build them with `scripts/package.sh`, then add them to Claude. Each `.skill` is a zip with the skill's folder and the license inside.
- **Start a project:** `skills/new-project/new-project.sh <dir> "<Name>" <domain> <github-owner> <bot-login>`. Then follow the new-project skill for the GitHub, Supabase and Cloudflare setup.
- **Keep a project current:** the consistency-sweep skill runs `scripts/playbook-drift.mjs --playbook <path to skills/new-project>` in the project. It applies the safe upgrades, merges three ways where both sides changed, and leaves only true conflicts for a hand merge.

## Changing the playbook

Read [`AGENTS.md`](AGENTS.md). In short:
- bump `VERSION` in both `project-playbook` and `new-project`;
- add a `CHANGELOG.md` section that says what each project must do after upgrading;
- run `scripts/selftest.sh` (the **Check** workflow runs it on every pull request).

## Contributing and license

Ideas and fixes are welcome: see [`CONTRIBUTING.md`](CONTRIBUTING.md). Report security problems privately ([`SECURITY.md`](SECURITY.md)).

[MIT](LICENSE) © 2026 JPAO25. Projects you scaffold with new-project are yours to license as you like.
