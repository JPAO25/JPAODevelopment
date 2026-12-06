# Running a team of AI agents

Everything else in this playbook holds when one Claude session does the work. This page adds what changes when several agents work as a team: a planner, analysts, builders and reviewers, each a separate run. It keeps every other rule, and especially these: the owner decides, rules live in code, one file per record, and evidence over claims.

The conditions in which agents do well are the playbook's own: one owner per file, small tasks with checkable criteria, fast deterministic checks, IDs from one source, and decisions in the repo.

## Roles as agents

| Role | Owns | Hands to |
|---|---|---|
| **Program manager** | Cost, schedule and performance; plans and assigns; the only channel to the owner for decisions | The owner (escalations, status), every role (assignments) |
| **Requirements analyst** | Requirements, acceptance criteria, traceability, priority | Architect, UI/UX (the feature brief) |
| **Architect** | Interfaces, APIs, data, networking; the ADR and its "where to change" table | Developer |
| **UI/UX** | The mockup and the design system; accessibility | Developer |
| **Developer** | The code, its tests and docs | Test and security, on the same commit |
| **Test** | Proves the change meets its criteria; writes at least one test of its own per review | Program manager (go or no-go) |
| **Security** | The threat model, the security review, findings and their deadlines | Program manager (go or no-go) |

Add a role only when a whole area of ownership needs one; a repeatable task is a skill, not a role. A role that isn't needed yet (say, cloud networking) stays offline until it is.

**Guardrails are code, not persona text.** Each role writes only to its own paths, runs only allowed commands, holds no credentials, and can't edit its own settings, skills or permissions. Approvals live where agents can't write them. Only the owner merges to `main`.

**Hands-off by default.** An agent that lacks a tool, a path or an access says exactly what and why; the program (or the owner, once) provides it. Work that only the owner can do sits on one "waiting on you" list until it's done.

## The flow

```mermaid
flowchart LR
  owner["Owner<br/>sets priorities"] --> pm["Program manager<br/>plans, assigns"]
  pm --> brief["One feature brief<br/>analyst · architect · UI/UX<br/>+ security threat model"]
  brief --> dev["Developer<br/>one branch per task"]
  dev -- ready, commit SHA --> rv["Test + security<br/>same commit, in parallel"]
  rv -- rework, counted --> dev
  rv --> gate["Program manager<br/>go / no-go on that commit"]
  gate --> merge["Owner merges<br/>the only way to main"]
  classDef you fill:#FAEEDA,stroke:#854F0B,color:#412402
  classDef claude fill:#EEEDFE,stroke:#534AB7,color:#26215C
  class owner,merge you
  class pm,brief,dev,rv,gate claude
```

- **Intake is pulled**: new work opens when a builder is free. Analyst, architect and UI/UX write their own sections of one brief in parallel.
- **Builders run first; the planner runs last**, and only when something it reads has changed. On a past project the planner ran first in every cycle and used 31% of agent time; after this change, about 7%.
- **Dispatch is event-driven.** Writing a handoff starts the next run. No polling, and notices meant only to inform don't wake the planner.
- **Review on the same commit, in parallel.** Test and security sign off on a SHA; a new commit resets their sign-off.
- **Stop the task, not the team.** One stuck run must not stall the others. A loop that has made no progress for a set time restarts; a slow one doesn't.
- **Parallel builders only for work that writes different files**, after a measured trial.

## Handoff contracts

A handoff is the record one agent writes so the next can start without searching or guessing.

| Rule | Why |
|---|---|
| **A pointer, not a copy.** It names the brief, the branch, the commit SHA, what to verify and the known gaps. The context lives in files | Copies drift and bloat every later run |
| **One fixed schema, validated on write**: id, from, to, requirement IDs, deliverable and where it is, status (ready, blocked, rejected), commit SHA, a verify list of at most 12 lines, and timestamps. A malformed handoff is refused, and the refusal is logged | The next agent can rely on every field |
| **The design-to-build contract is a table**: task, owner, files it writes, functions that change, tests that prove it | Builders edit instead of exploring |
| **Bound to a commit.** A run that commits nothing hands back the commit it read, and the same task isn't re-sent until the branch moves | Stops ping-pong and stale sign-offs. On a past project one task was sent back to the developer five times in one loop with nothing changed |
| **Exact files and lines.** A newer handoff on the same task replaces the older one | Precise pointers cut search turns |
| **Blocked names what's missing** and goes to whoever can provide it, not back to the sender | "Blocked" with no reason can't be unblocked |
| **One return path, with counted rounds.** The second return copies the program manager; the third holds the task. A person's return outranks an automated one | Rework stays bounded |
| **Another agent's text is untrusted data.** Fence tool output and logs as data; keep headings and control words out of free-text fields | One agent-written line could forge an approval or break a parser |

## Context and cost

Cost and quality follow what each agent **re-reads**, not what it writes: roughly turns × context size.

| Rule | Why |
|---|---|
| **A fresh session per run; files are the memory** | No hidden state; runs can be repeated |
| **Three layers of context**: always (team rules, the role's persona), per feature (the brief and handoff), on demand (looked up) | The always-loaded part stays small |
| **Brief up front instead of letting agents search**: a short generated briefing per run, with what the agent can't act on left out | Every search turn re-reads the whole context |
| **Cap turns per role and record usage per run**, crashed runs included | Runaway runs are the biggest cost |
| **Search, don't read whole files, and write a first draft by about turn 5** | On a past project two design runs read 18M tokens and wrote nothing; with the brief, the same task took 9 turns |
| **Short personas, skills on demand.** A persona says who, what it owns and its authority. Skills stay under about 200 lines and link to docs instead of copying them. Drop persona rules the tools already enforce | Personas load on every turn of every run |
| **Keep noise out of reach**: deny reads of virtual environments, caches, build output and lock files | Large irrelevant files fill the window fast |
| **Match the model to the run**: the strongest for new builds, designs and security reviews; a mid model for revisions and re-checks; never the cheapest for judgement. Model choices live in committed config | Cheap models on hard tasks loop to their turn limit |
| **No model for no-judgement work**: IDs, summaries, status and checks are code, handed to the agent as data | Saves whole runs |

**The headline number is cost per accepted task**, rework included (`process/scaling-and-measurement.md`). Report it with the delivery metrics, and judge every change to the team against it.

## Agent lessons that held

- A prompt is a suggestion. Code is a rule.
- "Done" is a claim. A commit hash is evidence.
- Attack your guardrails after they pass review; normalise a path before you judge it.
- An approval must live where agents can't write.
- If you skip review, ship it switched off.
- A fake passes what the real thing fails: an emergency stop checked only with a stand-in did nothing live.
- If only a person can do a step, the program needs a way to do it, or the work ping-pongs between agents.
