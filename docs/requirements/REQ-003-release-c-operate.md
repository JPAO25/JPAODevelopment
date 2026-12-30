# REQ-003: Release C (v3.2): ADR-0003 decides how production is watched, recovered and run

**Status:** Open (computed from the evidence below, never set by hand). **Deferred by the owner on 2026-12-30**, with no date: ADR-0003 isn't drafted until they take it up again
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v3.2 (or later; any order after Release A)
**From:** ADR-0001 rule 15, from the five-role SDLC review of v2.4.0 (draft v3, after round 2)
**Depends on:** Release A only (REQ-001: AC-13's fail-loud Health, AC-14's SBOM fix for P-6)

## Why

Release C's practices need their own decisions (paging, SLOs, the incident practice), so ADR-0001 names the scope and ADR-0003 decides it. Health's fail-loud fix moved into Release A (ADR-0001 rule 7). This file holds the rest of the scope and the round-1 findings ADR-0003 must answer. When ADR-0003 is accepted, its own requirements replace the provisional criteria below.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | ADR-0003 is accepted before Release C's first build pull request; it decides BP-22, BP-26, BP-29, BP-30 (the part Release A doesn't ship), BP-31, BP-32 and BP-33; every rule names a guard ID or `review`, follows ADR-0001 rule 3 (inert until opt-in), states its exit cost, and keeps context budgets (ADR-0001 rule 15); Q-1 is answered | ADR-0003's status line and Requirements table; `guard:trace`; `guard:budgets` | — |
| AC-2 | ADR-0003's Reviews or resolution table answers every carried finding below | Review of ADR-0003 | — |

## Provisional scope (re-drafted by ADR-0003)

| ID | Practice | Draft v1 criterion, with round-1 amendments |
|---|---|---|
| P-1 | BP-29 | A seeded `docs/architecture/slo.md` with 1 to 3 SLIs and a budget policy; placeholders skip until the project opts in (ADR-0001 rule 3); the release workflow and status report read the budget |
| P-2 | BP-30 | A dead-man's switch watches the monitor; the Python stack ships Health; paging follows burn rate. (Fetch timeouts and the always-run issue step are in Release A) |
| P-3 | BP-31 | One severity scale everywhere, a live incident doc, postmortem actions with due dates, pre-approved generic mitigations (*Changed 2026-12-30:* not for production: the owner approves each production action when it's needed) |
| P-4 | BP-32 | Timeouts, capped backoff with jitter, retries at one layer, a degraded mode per dependency; edge rate limiting on the default stack. A fetch-without-timeout guard reads its opt-in, because seed files (`src/bot.mjs`, `scripts/health.mjs`) have such fetches today |
| P-5 | BP-22 | A seeded `docs/security/identities.md` with expiries the check enforces (ADR-0001 rule 12's timing); MFA and break-glass rules in a new standard file, not in the baseline, to keep budgets |
| P-6 | BP-26 | A 30-minute watch period after each Release, ending early on the production smoke issue or the Health issue; the deploy tool pinned; builds promoted, not rebuilt |
| P-7 | BP-33 | An operational readiness checklist for the first release of a service or outside dependency |

**Carried findings:** DEV-12; SRE-13; SRE-E4 (the remainder: the Python stack's Health); ARCH-07 and ARCH-12 for these practices; ARCH-03 **(blocking)** (P-5's placement). Findings marked **(blocking)** were blocking in ADR-0001's review: ADR-0003 must answer them, and AC-2 isn't Met until their reviewer agrees or the owner decides.

## Questions for ADR-0003

| # | Question | Options | Recommended (draft v1) |
|---|---|---|---|
| Q-1 | Paging: which channel, and which hours are covered? (draft v1's D6) | The owner's phone, by push or SMS; hours to be named | Phone push, with covered hours stated in `AGENTS.md` |

## Security acceptance criteria

To be drafted with ADR-0003. P-5 changes identities and access, so it gets security criteria and the security reviewer.

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-0001, rule 15 |
| Pull requests | — |
| Tests | — |
