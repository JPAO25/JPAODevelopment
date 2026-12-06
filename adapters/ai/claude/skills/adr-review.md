# adr-review with Claude

How the **adr-review** skill's sessions and model tiers map onto Claude.

## Models

| Playbook tier | Claude model | Used for |
|---|---|---|
| Strongest | Opus, or a newer tier above it when the account has one | The resolver, always; every reviewer of a high-impact ADR |
| Lighter | Sonnet | Reviewers of a standard ADR |
| Not used | Haiku | Never for a review or a resolution: both are judgement |

A project can override these in `AGENTS.md` `## This project`, for example "ADR resolver: Opus; ADR reviewers: Sonnet". Record the exact model each session ran on in the review folder's README.

## Separate sessions

In Claude Code, the coordinator starts each reviewer and the resolver with the Agent tool:
- use the `general-purpose` agent type, never `fork`, because a fork inherits the coordinator's conversation and isn't blind;
- set `model` to `opus` or `sonnet` from the table;
- run the round's reviewers in the same turn, so they work in parallel.

Each prompt holds only:
- the ADR's path and branch;
- the role;
- where to write its report;
- the **independent-review** skill's design-review instructions for the role.

For a re-review, the prompt adds the revised ADR and the resolution table.

The resolver's prompt holds:
- the ADR;
- the round's report paths;
- the outcome rules from step 5 of the skill;
- the instruction to write the revised ADR and `round<N>-resolution.md`.

If the Agent tool isn't available (for example, in a chat without Claude Code), run each role in a new Claude Code session started from the same branch, and pass reports between them as files.

## Example: one round of a standard ADR

```text
Agent(general-purpose, model=sonnet): "You are the Security reviewer of docs/adr/0007-*.md on branch adr/0007. ... write docs/research/2027-03-02-adr-0007-review/round1-security.md"
Agent(general-purpose, model=sonnet): "You are the Developer reviewer ..."   (same turn)
Agent(general-purpose, model=opus):   "You are the resolver. Read the ADR and round1-*.md ... write round1-resolution.md and the revised ADR"
```
