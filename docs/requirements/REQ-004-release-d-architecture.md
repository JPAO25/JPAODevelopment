# REQ-004: Release D (v3.3): ADR-0004 decides how the architecture is made checkable and the measures compute themselves

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v3.3 (or later; any order after Release A)
**From:** ADR-0001 rule 15, from the five-role SDLC review of v2.4.0 (draft v3, after round 2)
**Depends on:** Release A only (REQ-001: AC-1's guard registry, which P-7's layer guard registers in)

## Why

Release D's practices need their own decisions (platform settings as code, the architecture reviewer, the layer guard's format), so ADR-0001 names the scope and ADR-0004 decides it. Current standards (BP-23) moved into Release A. This file holds the rest of the scope and the round-1 findings ADR-0004 must answer. When ADR-0004 is accepted, its own requirements ([REQ-009](REQ-009-checkable-architecture.md), [REQ-010](REQ-010-contracts-and-scans.md) and [REQ-011](REQ-011-settings-and-measures.md)) replace the provisional criteria below.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | ADR-0004 is accepted before Release D's first build pull request; it decides BP-02, BP-03, BP-04, BP-05, BP-06, BP-12, BP-15, BP-16, BP-17, BP-27 and BP-34; every rule names a guard ID or `review`, follows ADR-0001 rule 3 (inert until opt-in), states its exit cost, and keeps context budgets (ADR-0001 rule 15); Q-1 is answered | ADR-0004's status line and Requirements table; `guard:trace`; `guard:budgets` | — |
| AC-2 | ADR-0004's Reviews or resolution table answers every carried finding below | Review of ADR-0004 | — |

## Provisional scope (re-drafted by ADR-0004)

| ID | Practice | Draft v1 criterion, with round-1 amendments |
|---|---|---|
| P-1 | BP-02 | The charter ranks quality attributes; QAS-nn scenarios in the requirement template; **validate-acceptance** treats them like criteria (in a new standard file: validate-acceptance's Level 1 is 286 of 300) |
| P-2 | BP-03 | An Architecture row in the design-review roster, used by **adr-review** for public interfaces, the data model and new services (in a new standard file: adr-review's Level 1 is 295 of 300). *Done early 2026-12-30:* the Architecture row and its use by **adr-review** and **independent-review** shipped at the owner's request (ADR-0001, Amendments). ADR-0004 still decides P-1's quality attributes for it |
| P-3 | BP-04 | ADRs carry "Revisit when" and "Review by"; Rejected and Deprecated statuses; a passed review date follows ADR-0001 rule 12 |
| P-4 | BP-05 | An arc42-lite overview template with a container table whose folders the check verifies |
| P-5 | BP-06 | Tech-stack tables carry ring, review date and exit cost; the charter names the data region |
| P-6 | BP-12 | Fast-tier and full-check durations recorded as a measure, not a failing check (`core/validation.md:85`: no wall-clock budgets); a `.node-version` or `.python-version` file CI reads |
| P-7 | BP-15 | Each stack ships an `architecture-rules` table and `guard:layers`, failing on a forbidden import |
| P-8 | BP-16 | Event schemas, at-least-once delivery and signed webhooks in `api-design.md`; documented examples run as contract tests |
| P-9 | BP-17 | SAST on every change where a stack has an analyzer, and a DAST baseline at Release; an SSDF map; a seeded `SECURITY.md` |
| P-10 | BP-27 | Platform settings in a seeded `config/platform.json` with a weekly drift check |
| P-11 | BP-34 | DORA's five measures and unit cost computed by script; a supported-version window |

**Carried findings:** DEV-13; ARCH-03 **(blocking)** (P-1, P-2); ARCH-07 and ARCH-12 for these practices; ARCH-09 (one practice per criterion: P-9 and P-10/P-11 were bundled in draft v1); ARCH-10 (BP-23 removed from this scope); ARCH-11 (DORA measures are this release's, not Release C's). Findings marked **(blocking)** were blocking in ADR-0001's review: ADR-0004 must answer them, and AC-2 isn't Met until their reviewer agrees or the owner decides.

## Questions for ADR-0004

| # | Question | Options | Recommended (draft v1) |
|---|---|---|---|
| Q-1 | Platform settings as code? (draft v1's D5) | (a) JSON plus a weekly read-only drift check (b) infrastructure-as-code | (a) by default, (b) as an ADR option on the Advanced profile |

## Security acceptance criteria

None here: this requirement is the acceptance gate. The security criteria are in REQ-009 to REQ-011; the security reviewer read P-8's and P-9's rules in both rounds.

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-0001, rule 15; [ADR-0004](../adr/0004-checkable-architecture.md), all rules (the acceptance gate) |
| Pull requests | — |
| Tests | — |
