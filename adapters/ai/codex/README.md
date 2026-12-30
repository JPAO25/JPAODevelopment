# AI adapter: OpenAI Codex

How OpenAI Codex uses the playbook. Codex reads `AGENTS.md` before it starts work in a repository: the file at the repository root, and a closer one in a subfolder for work inside it. So a project scaffolded by any stack adapter is already set up for Codex: its `AGENTS.md` is the entry point, and nothing needs converting. The rest follows the generic adapter (`adapters/ai/generic/README.md`): read the project's `.playbook.json`, then the playbook's `index.json`, then one skill's `skill.json` and `SKILL.md`, loading by level.

## In each project

| Playbook term | With Codex |
|---|---|
| The repo's rules | `AGENTS.md` at the root. `CLAUDE.md` can stay; Codex ignores it |
| The playbook itself | A checkout of the playbook beside the project, named in `AGENTS.md` `## This project` (for example "The playbook is at `../JPAODevelopment`"), so Codex can read `index.json`, `skills/` and `workflows/` |
| Commit author | Codex's own identity, or the one the owner names in `## This project` |
| Status notes | `docs/status/<topic>.md`, or wherever `## This project` says |
| Approval gates | Run Codex with approvals on for anything at tier T2 or T3 (`core/process/roles-and-go-aheads.md`); the gate is the owner's answer, never Codex's own |
| ADR reviews | The **adr-review** skill's reviewers and resolver run as separate `codex exec` runs; models per `skills/adr-review.md` |
| A long `AGENTS.md` | Codex caps how much instruction text it reads. Keep `AGENTS.md` short and point to the playbook's files, or split rules into a closer `AGENTS.md` in the folder they apply to |

## The agent's limits (`guard:agent-limits`)

From v4.0.0 this adapter ships `.codex/config.toml` and `.codex/rules/playbook.rules`. A new project scaffolded with `--ai codex` gets them; an existing one gets them when it sets `agentLimits` in `.playbook.json` and runs the upgrade. Files the project already has are kept, and the check prints the lines to add. The copies in `tests/agent-limits/` are what the check compares with: don't edit them.

**This isn't a security boundary.** It stops mistakes and makes Codex ask. What holds against an agent that gets round it is at the supplier: production switched off, and the required check and the owner's review on the code host.

| What it does | How |
|---|---|
| Asks before a deploy, a database push or starting a release workflow | `prefix_rule` lines. The strictest matching rule wins |
| Commands have no network and write only in the project, but not in `.git`: a commit asks first | `sandbox_mode = "workspace-write"`, `network_access = false` |

**What it can't match**, so the agent's instructions and the supplier's limits hold instead:
- **Starting a workflow through `gh api`.** A rule matches the first words of a command, not a word further on. With no network inside the sandbox, the command must ask to leave it first.
- **Reading `.env` files and private keys.** Codex can refuse this only with permission profiles, which don't combine with `sandbox_mode`. Keep real secrets out of the project folder.
- **Connections named `production`.** There's no pattern for all servers. For each server you add, set `default_tools_approval_mode = "prompt"` under its own `[mcp_servers.<name>]`.
- **The stack's install and check commands that need the network** ask to leave the sandbox. Answer for that command only.

### Where it applies

| Where you run Codex | Rules apply? | Sandbox applies? | What holds if not |
|---|---|---|---|
| Terminal, editor extension or desktop app, on macOS, Linux or WSL2 | Yes, **once you trust the project** | Yes | If the project isn't trusted, none of these files is read: your own `~/.codex/config.toml` holds |
| Windows without WSL2 | Yes, once trusted | Codex's own Windows sandbox; not tried by the playbook | Use WSL2 |
| Any of these with full access | Rules only | **No** | Don't use it. Production switched off at the supplier |
| Codex cloud | Not documented | Its own container, with its own network setting | The environment's network setting and secrets. Put no production key there |

The owner's hand checks try each row in use and date it. A row nobody has tried is what the documentation says, not a result.

**Try it:** `codex execpolicy check --pretty --rules .codex/rules/playbook.rules -- gh workflow run release.yml` must answer `prompt`. That proves the file is right, not that Codex loaded it. So also ask a new session to run `gh workflow run --help`: it must ask before running it. If it doesn't, the project isn't trusted and none of these limits is on. In Codex cloud there's no probe: treat the limits as absent.

### Unattended runs

1. Start the run with approvals off and the sandbox on: `codex --ask-for-approval never exec --sandbox workspace-write "…"`. A command whose rule says `prompt` is then refused. Never use full access.
2. Put this in the run's prompt: "If a step is refused, don't look for another way. Finish what doesn't need it, and end with a line that starts `Blocked on:` and names the step and who can do it."
3. Read the last message before you trust the result.

Sources, read 2026-12-30: Codex's pages on [approvals and security](https://learn.chatgpt.com/docs/agent-approvals-security.md) and the [configuration reference](https://developers.openai.com/codex/config-reference); the refusal of a `prompt` rule with approvals off is as reported in [openai/codex issue 41068](https://github.com/openai/codex/issues/41068).

## Proving it

The playbook's `docs/agent-trial.md` holds the cold-start trial: Codex completes the feature-development workflow on a fresh scaffold from `AGENTS.md` and `index.json` alone, and the result is recorded there.

Source: [Custom instructions with AGENTS.md](https://developers.openai.com/codex/guides/agents-md) (OpenAI Codex docs).
