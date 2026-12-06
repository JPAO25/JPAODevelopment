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

## Proving it

The playbook's `docs/agent-trial.md` holds the cold-start trial: Codex completes the feature-development workflow on a fresh scaffold from `AGENTS.md` and `index.json` alone, and the result is recorded there.

Source: [Custom instructions with AGENTS.md](https://developers.openai.com/codex/guides/agents-md) (OpenAI Codex docs).
