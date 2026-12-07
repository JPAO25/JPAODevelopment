# REQ-003: Release C (v2.7): production is watched, recovered and run by a written practice

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v2.7
**From:** ADR-0001, from the five-role SDLC review of v2.4.0

## Why

The playbook should do what it says, and keep up with how software is built with agents. This requirement carries ADR-0001's rule(s) 7.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | A seeded `docs/architecture/slo.md` with 1 to 3 SLIs and a budget policy; the check fails on placeholders; the release workflow and status report read the budget (BP-29) | Docs guard test; **status-report** skill text | — |
| AC-2 | Health fetches time out, the issue step always runs, a dead-man's switch watches the monitor, and the Python stack ships Health; paging follows burn rate (BP-30) | Workflows test; health script test | — |
| AC-3 | One severity scale everywhere, a live incident doc, postmortem actions with due dates, and pre-approved generic mitigations (BP-31) | Validator grep for one scale; **production-incident** skill text | — |
| AC-4 | Timeouts, capped backoff with jitter, retries at one layer, and a degraded mode per dependency; edge rate limiting on the default stack (BP-32) | Engineering guard flags fetch without a timeout | — |
| AC-5 | A seeded `docs/security/identities.md` with expiries the check enforces; MFA and break-glass rules in the baseline (BP-22) | Identity guard test | — |
| AC-6 | A 30-minute watch period after each Release; the deploy tool pinned; builds promoted, not rebuilt (BP-26) | **release** skill text; SBOM lists the deploy tool | — |
| AC-7 | An operational readiness checklist in `sdlc.md` for the first release of a service or outside dependency (BP-33) | Review | — |

## Security acceptance criteria

Covered by the criteria above, which change guards, the release gate and agent permissions; each new guard is checked by the security reviewer in its pull request's diff-only review.

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-0001, rule(s) 7 |
| Pull requests | — |
| Tests | — |
