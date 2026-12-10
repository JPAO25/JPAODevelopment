# {{PROJECT}} documentation

Start with [the architecture overview](architecture/overview.md), then [development workflows](development.md). The project's [`README.md`](../README.md) describes what it does; [`AGENTS.md`](../AGENTS.md) holds the rules every change follows.

## Architecture

| Page | What it covers |
|---|---|
| [Overview](architecture/overview.md) | The stack, the parts and the outside services |
| [CI and deploys](architecture/ci-cd.md) | Workflows, the bot, how a change reaches the site |
| [Database](architecture/database.md) | Who can reach what, tables, scheduled jobs |
| [Tech stack](architecture/tech-stack.md) | Every direct dependency, what it's for and who decided it |
| [Interfaces](api/openapi.json) | Every interface, external and internal, and every outside API called (OpenAPI 3.1). See it locally: `npm ci --prefix tools/api-docs --ignore-scripts` once, then `node scripts/api-docs.mjs` |

## Guides

| Page | What it covers |
|---|---|
| [Development workflows](development.md) | How to make each kind of change |
| [Design system](design-system.md) | Palette, page identities, shared components |
| [Decision log](decisions.md) | Every owner decision, newest first, written the same turn |
| [Technical debt](tech-debt.md) | Every known shortcut, its cost, its fix, its owner and when it's next reviewed |
{{#PROFILE advanced}}
| [RACI](team/raci.md) | Who is responsible, accountable, consulted and informed for each activity |
{{/PROFILE}}

## Runbooks

| Runbook | When |
|---|---|
| [Applying a migration](runbooks/migrations.md) | After a database PR merges (staging) and at Release (production) |
| [Releasing](runbooks/release.md) | Releasing, versions and rolling back |
| [The live-site check](runbooks/live-site-check.md) | After any change to a live system |
| [Incident response](runbooks/incident-response.md) | Something is broken in production |
| [Backup and restore](runbooks/backup-and-restore.md) | Setting up the nightly dump, the restore drill, and before a contract migration |

## Decisions (ADRs)

| ADR | Decision |
|---|---|
| [0001](adr/0001-security-baseline.md) | Security baseline (accepted) |

| Page | What it covers |
|---|---|
| [Delivery record](adr/delivery-record.md) | What each decision became: PRs, tests, the check by hand, known limits |
| [Checks to do by hand](adr/verify-by-hand.md) | One checklist per decision that depends on an outside system the tests stand in for |

## Security

| Page | What it covers |
|---|---|
| [Risk register](security/risk-register.md) | Known risks and their status |
