# {{PROJECT}} documentation

Start with [the architecture overview](architecture/overview.md), then [development](development.md). The project's [`README.md`](../README.md) describes what it does; [`AGENTS.md`](../AGENTS.md) holds the rules every change follows.

## Architecture

| Page | What it covers |
|---|---|
| [Overview](architecture/overview.md) | The run, the guard, the sources and the data |
| [CI and runs](architecture/ci-cd.md) | Every workflow, when it runs and what it can write |
| [Tech stack](architecture/tech-stack.md) | Every direct dependency, what it's for and who decided it |
| [Interfaces](api/openapi.json) | Every interface, external and internal, and every outside API called (OpenAPI 3.1). See it locally: `npm ci --prefix tools/api-docs --ignore-scripts` once, then `node scripts/api-docs.mjs` |

## Guides

| Page | What it covers |
|---|---|
| [Development](development.md) | Adding a source or a field, a dry run, the SBOM |
| [Decision log](decisions.md) | Every owner decision, newest first, written the same turn |
| [Technical debt](tech-debt.md) | Every known shortcut, its cost, its fix, its owner and when it's next reviewed |
{{#PROFILE advanced}}
| [RACI](team/raci.md) | Who is responsible, accountable, consulted and informed for each activity |
{{/PROFILE}}

## Runbooks

| Runbook | When |
|---|---|
| [Stop the bot](runbooks/kill-switch.md) | It's fetching what it shouldn't, too much, or producing bad data |
| [Incident response](runbooks/incident-response.md) | A run failed, the data is wrong, or a source complains |

## Decisions (ADRs)

| ADR | Decision |
|---|---|
| [0001](adr/0001-bot-safety-baseline.md) | The bot's safety baseline (accepted) |

| Page | What it covers |
|---|---|
| [Delivery record](adr/delivery-record.md) | What each decision became: PRs, tests, the check by hand, known limits |
| [Checks to do by hand](adr/verify-by-hand.md) | One checklist per decision that depends on an outside system the tests stand in for |

## Security

| Page | What it covers |
|---|---|
| [Risk register](security/risk-register.md) | Known risks and their status |
