# REQ-004: Release D (v2.8): the architecture is checkable, and the measures compute themselves

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v2.8
**From:** ADR-0001, from the five-role SDLC review of v2.4.0

## Why

The playbook should do what it says, and keep up with how software is built with agents. This requirement carries ADR-0001's rule(s) 8.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | The charter ranks quality attributes; QAS-nn scenarios in the requirement template; **validate-acceptance** treats them like criteria (BP-02) | Docs guard fails a QAS with no proof | — |
| AC-2 | An Architecture row in the design-review roster, used by **adr-review** for public interfaces, the data model and new services (BP-03) | Review of the skill text | — |
| AC-3 | ADRs carry "Revisit when" and "Review by"; Rejected and Deprecated statuses exist; a passed review date fails the check (BP-04) | Docs guard test | — |
| AC-4 | The overview template is arc42-lite with a container table whose folders the check verifies (BP-05) | Docs guard test | — |
| AC-5 | Tech-stack tables carry ring, review date and exit cost; the charter names the data region (BP-06) | Review | — |
| AC-6 | Fast-tier and full-check time budgets, and a `.node-version` or `.python-version` file CI reads (BP-12) | Workflows test | — |
| AC-7 | Each stack ships an `architecture-rules` table and a guard that fails on a forbidden import (BP-15) | Layer guard test, broken once | — |
| AC-8 | Event schemas, at-least-once delivery and signed webhooks in `api-design.md`; documented examples run as contract tests (BP-16) | Contract test in the Python stack | — |
| AC-9 | SAST on every change where a stack has an analyzer, and a DAST baseline at Release; current standards cited, an SSDF map, and a seeded `SECURITY.md` (BP-17, BP-23) | Adapter steps; validator grep | — |
| AC-10 | Platform settings in a seeded `config/platform.json` with a weekly drift check; DORA's five measures and unit cost by script; a supported-version window (BP-27, BP-34) | Drift script test; measures script test | — |

## Security acceptance criteria

Covered by the criteria above, which change guards, the release gate and agent permissions; each new guard is checked by the security reviewer in its pull request's diff-only review.

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-0001, rule(s) 8 |
| Pull requests | — |
| Tests | — |
