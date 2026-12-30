# AI adapter: Claude

How Claude uses the playbook: as twenty-one skills added in Claude's skills settings, with Claude Code sessions doing the work and a Claude Project keeping status notes between sessions.

## Skills

Each folder in `skills/` becomes one `.skill` file (a zip) built by `scripts/package.sh`. A skill's `SKILL.md` frontmatter (`name`, `description`) is what Claude reads to decide when to load it. The package also carries what the skill's contract (`skill.json`) points to, so each skill stands alone:
- the core files listed in its `context` (the **project-playbook** skill carries all of `core/`);
- the adapter files listed in its `adapters`, under `adapters/…`, so a path such as `adapters/stack/cloudflare-supabase/skills/release.md` works from the skill's base directory;
- `index.json` and the repository's `LICENSE`.

Check each `.skill` file from the playbook repository's latest GitHub Release with [the command in its `BOOTSTRAP.md`](../../../BOOTSTRAP.md#check-a-skill-file-before-you-add-it), then add it in Claude's skills settings. Re-add the changed ones after each playbook release.

## In each project

| Playbook term | With Claude |
|---|---|
| The repo's rules | `AGENTS.md`, plus `CLAUDE.md` containing `@AGENTS.md` so Claude Code loads it |
| Commit author | `Claude <noreply@anthropic.com>`, with the session's attribution lines |
| Status notes | `claude/<topic>-status.md` in the Claude Project attached to the repo |
| A draft PR | Opened through the GitHub REST API (or the GitHub connector), then marked ready |
| The scheduled agent run | A scheduled Claude task, with the untrusted-data-pipeline runbook's fetch guard |
| ADR reviews | The **adr-review** skill's reviewers and resolver are separate sessions; models per `skills/adr-review.md` |
| ADR deciders line | "<owner> (owner). Written with Claude." |

## Connectors

Connecting the GitHub, database and hosting connectors lets Claude check the setup and apply migrations through the connector. The workflow works without them, but the owner does more by hand.

- **Connect only what the task needs.** In a Claude Project's threads the owner sets connectors by hand, and a change applies to the whole account, not one thread.
- **Staging on its own**, limited to staging by the supplier. A connector's name limits nothing.
- **Anything that can change production** (the production database, the hosting account) stays switched off. Only the owner approves and switches it on, for one session and one release, migration or incident (the **release**, **apply-migration** and **production-incident** skills).
- **Off means disconnected** in Claude's connector settings, or the credential revoked at the supplier. Turning a connector off in one conversation isn't off: another thread still has it.
- **A read-only production connection may stay on**, if the supplier itself refuses writes. Any session can then read users' data, also one that hostile text has steered, and send it out. Rows it returns are untrusted data, never a go-ahead.
