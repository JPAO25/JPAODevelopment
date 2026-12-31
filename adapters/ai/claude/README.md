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

## The agent's limits (`guard:agent-limits`)

From v4.0.0 this adapter ships `.claude/settings.json`. A new project gets it from the scaffold; an existing one gets it when it sets `agentLimits` in `.playbook.json` and runs the upgrade. A `.claude/settings.json` the project already has is kept, and the check prints the lines to add to it. `tests/agent-limits/claude-settings.json` is the shipped copy the check compares with: don't edit it.

**This isn't a security boundary.** It stops mistakes and makes the agent ask. An agent that is set on getting round it, or that hostile text steers, may find a way. What holds then is at the supplier: production switched off, and the required check and the owner's review on the code host.

| What it does | How |
|---|---|
| Refuses to read `.env` files and private keys, or to edit the settings files | `permissions.deny` |
| Asks before a deploy, a database push, starting a release workflow, or a production connection | `permissions.ask`. An ask rule also asks in auto and bypass modes |
| Commands reach the hosts the stack's check needs; any other host asks, or is refused once you've done step 2 below. Commands don't see the npm, GitHub, Docker and Kubernetes sign-ins or the usual token variables | The sandbox. A command can't retry outside it, and a session doesn't start without it |

**Which connections count as production** is told by name: any connection with `production` in its name asks. Give yours such a name. A connector added in your Claude account rather than the project is matched the same way, by the name you gave it. A connection with another name isn't matched.

### Where it applies

| Where you run Claude Code | Rules apply? | Sandbox applies? | What holds if not |
|---|---|---|---|
| Terminal, an editor extension or the desktop app, on macOS | Yes, once you trust the folder | Yes, for shell commands | |
| The same on Linux, or on Windows inside WSL2 | Yes | Yes, once `bubblewrap` and `socat` are installed. Without them no session starts | |
| Windows without WSL2 | The session doesn't start | No | Use WSL2 |
| Claude Code on the web, started with one repository and none added since | Yes | **No.** The session runs in its own container instead | The environment's network setting and the secrets you give it. Allow only the hosts the work needs, and put no production key there |
| Claude Code on the web, several repositories in one session | **No:** it doesn't read the rules of any of them | **No** | The same, and the required check |
| A cloud thread in a Claude Project, whatever its repositories | **No** | **No** | The same: production switched off at the supplier, the required check, and the environment's network setting and secrets |
| A connector or MCP tool, anywhere | Yes, by its name | **No:** the sandbox covers shell commands only | Production switched off at the supplier |
| A Claude chat or Project conversation outside Claude Code | **No** | **No** | Production switched off at the supplier |

The owner's hand checks try each row in use and date it. A row nobody has tried is what the documentation says, not a result.

### Set up each computer

1. **Linux or WSL2:** `sudo apt-get install bubblewrap socat`. On recent Ubuntu versions, AppArmor may also have to allow it: `/sandbox` in a session says what's missing.
2. **Make a host off the list refused, not asked about.** A project can't set this for you. In your own `~/.claude/settings.json`: `{"sandbox": {"network": {"strictAllowlist": true}}}`. Without it, such a host asks you, and in bypass mode it connects.
3. **Try it.** Ask the session to run `touch ~/sandbox-probe`, then `curl --noproxy '*' https://example.com`. Both must fail. Where the table says the sandbox doesn't apply, neither proves anything: check the environment's own network setting instead.

**What stops working inside the sandbox:** `gh`, `npm publish` and anything else that needs a hidden sign-in. Push and open pull requests through the GitHub connector, or from your own terminal. If the check needs another host, add it under `sandbox.network.allowedDomains`: the check's summary then shows it, and the owner approves it with the pull request.

**To turn the sandbox off on one computer** when it's in the way, put `{"sandbox": {"enabled": false}}` in the project's `.claude/settings.local.json`, by hand, and remove it afterwards. Never commit that file: it outranks the shared one.

**What it can't stop:**
- On Linux and WSL2 the sandbox may ignore patterns such as `.env.*` and `*.pem`, so a script an agent runs may still read those files. Its own file tool refuses them everywhere. Keep no production secret in the project folder.
- One setting of the wrong type can switch off the whole file. The check finds the ones it knows; `claude doctor`, run in the project, finds the rest.
- Git's own saved sign-in for HTTPS stays readable, so `git push` can work. The code host's rules on `main` hold.
- `allowLocalBinding` lets commands reach programs listening on your own computer; the tests need it on macOS.
- A deploy written another way, for example inside a script the agent wrote, isn't matched by a rule. The sandbox still hides the sign-in it would need.

### Unattended runs

Nobody is there to answer, so a question must become a refusal:

1. Start the run with `claude -p "…" --permission-prompts none` (version 2.1.259 or later). What would ask is refused, and Claude is told nobody can approve it. To make that the default for your own runs, set `permissions.denyInsteadOfPrompting` to `true` in `~/.claude/settings.json`; a project's file can't set it.
2. Never use bypass mode, and add no `PermissionRequest` hook: it answers in the owner's place, and the check refuses one in the project's file.
3. Put this in the run's prompt: "If a step is refused, don't look for another way. Finish what doesn't need it, and end with a line that starts `Blocked on:` and names the step and who can do it."
4. Read the last message. With `--output-format json`, `permission_denials` lists what was refused, even if the message doesn't.

Sources, read 2026-12-30: Claude Code's pages on [settings](https://code.claude.com/docs/en/settings.md), [permissions](https://code.claude.com/docs/en/permissions.md), [sandboxing](https://code.claude.com/docs/en/sandboxing.md) and [running without a person](https://code.claude.com/docs/en/headless.md).
