# ADR-0001: the bot's safety baseline

**Status:** Accepted ({{TODAY}}) · **Deciders:** {{OWNER}} (owner) · **Builds on:** the playbook's security baseline and untrusted-data-pipeline runbook

## Context

{{PROJECT}} acts on its own, on a clock, and reads content written by strangers. A bot like that can be steered by what it reads, can fetch far more than intended, and can keep doing harm while nobody's watching.

## Decision

| Rule | Enforced by |
|---|---|
| Fetch only https URLs on allowlisted hosts, checked on every redirect hop | `guard:fetch-allowlist` (`tests/guard.test.mjs`) |
| A budget of fetches and bytes per run; going over stops the run | `guard:fetch-budget` |
| A kill switch that stops a run before anything is fetched, without a deploy | `guard:kill-switch`; review: `tests/bot.test.mjs`, "the kill switch stops a run before anything is fetched" |
| Fetched items keep only known fields, with types and limits | `guard:untrusted-items` |
| An empty run, or a redirect off the allowlist, fails loudly | review: `tests/bot.test.mjs`, "a run that redirects off the allowlist fails" |
| Workflows read-only, pinned, with timeouts; nothing that can push runs on a pull request | `guard:workflows` |
| A new host needs a supplier assessment and the owner's approval | review: the PR template's security checklist |

## Security

Assets: the sources' goodwill, the data's integrity, and any account the bot holds. Entry points: every fetched response. Trust boundary: the guard. Each threat (steering by content, runaway fetching, poisoned data, a leaked token) is met by a rule above.

## Consequences

Adding a source is slower, on purpose. A run with nothing new fails, so a quiet source shows up at once instead of weeks later.
