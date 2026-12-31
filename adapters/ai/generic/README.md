# AI adapter: any agent

How an agent on any platform uses the playbook without a skills system: it reads files, in levels, and follows the same contracts.

## Start

1. Read the project's `AGENTS.md`. It names the playbook version and holds the project's own rules.
2. Read the project's `.playbook.json` for its profile and adapters.
3. Read the playbook's `index.json` (Level 0). Pick the one skill whose purpose matches the task; if two could, read both descriptions at the top of their `SKILL.md`.
4. Read that skill's `skill.json`, then load exactly the files its `context` lists (Level 1 from `core/`, Level 3 from the project), then its `SKILL.md` (Level 2).
5. Where `SKILL.md` names a step for the stack, CI or AI platform, follow the adapter file its `adapters` lists.
6. Stay inside the contract's `guardrails`: never act above its risk tier without the owner's go-ahead (`core/process/roles-and-go-aheads.md`), and stop at any `escalation` condition.
7. Finish only when every item in its `validation` has evidence.

## Conventions when the platform has none

| Playbook term | Default |
|---|---|
| Commit author | The platform's agent identity, or the one the owner names in `AGENTS.md` `## This project` |
| Status notes | `docs/status/<topic>.md` on a branch the owner merges, or wherever `AGENTS.md` says |
| Rules file | `AGENTS.md` only; no pointer file needed |

## The agent's limits

This adapter ships no settings file, because it doesn't know the platform. With `agentLimits` on, `guard:agent-limits` says there's nothing to check. That is a gap, not a pass:

| Where the agent runs | Rules apply? | Sandbox applies? | What holds if not |
|---|---|---|---|
| Any platform without its own adapter | **No:** only the text in `AGENTS.md` | Only what you set up on that platform | Production switched off at the supplier, and the required check and the owner's review on the code host |

**This isn't a security boundary.** If the platform has settings for it, set the same limits by hand: ask before a deploy, a database push or starting a release; no reading of `.env` files or private keys; no network beyond the hosts the check needs; no editing of its own settings.

**Unattended runs:** choose the platform's setting that refuses whatever would ask. If it has none, give the run no tool that needs a go-ahead. Put this in its prompt: "If a step is refused, don't look for another way. Finish what doesn't need it, and end with a line that starts `Blocked on:` and names the step and who can do it."

A second platform would prove this adapter; it hasn't been run yet: it must complete the feature workflow from `AGENTS.md` and `index.json` alone.
