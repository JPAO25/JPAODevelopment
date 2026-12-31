# {{PROJECT}} charter

**Owner:** {{OWNER}}. **Written:** YYYY-MM-DD. **Next review:** YYYY-MM-DD (or when a goal or constraint changes).

One page. Every requirement and ADR names the goal below that it serves. A change to this page is the owner's decision.

## The problem

{{Two or three sentences: who has the problem, what it costs them today, and how we know (evidence, not opinion).}}

## Who it's for

| User | What they need to do | How often |
|---|---|---|
| {{e.g. a visitor looking for events this weekend}} | {{find them in under a minute on a phone}} | {{weekly}} |

## Goals (success in numbers)

| ID | Goal | Measured by | Target and date |
|---|---|---|---|
| G1 | {{e.g. people find an event they go to}} | {{saves per week, first-party counting}} | {{500 a week by YYYY-MM-DD}} |
| G2 | … | … | … |

## What matters most (quality attributes, ranked)

Three to five, most important first. When two conflict, the higher one wins, and a design that serves a lower one at a higher one's cost is a finding. Each has at least one scenario with a number in a requirement (`QAS-nn`).

1. {{e.g. security}}
2. {{e.g. cost}}
3. {{e.g. speed}}

## Out of scope

- {{What this project will not do, so nobody builds it by accident.}}

## Constraints

| Constraint | Limit |
|---|---|
| Budget | {{e.g. free plans only; any paid service is the owner's decision}} |
| Deadline | {{e.g. live before YYYY-MM-DD}} |
| Compliance and privacy | {{e.g. no cookies, no third-party analytics, data kept at most 13 months}} |
| Data region | {{where personal data is stored, e.g. "the EU only", or "none is stored"}} |
| Security standard | {{OWASP ASVS 5.0 Level 2 and the OWASP Top 10:2025, per the security baseline}} |

## Risks and assumptions at the start

- {{Each one line, with who checks it and by when. Security risks go in `docs/security/risk-register.md`.}}
