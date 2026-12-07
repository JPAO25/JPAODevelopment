# REQ-002: Release B (v2.6): agents are governed in code, and review effort follows risk

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v2.6
**From:** ADR-0001, from the five-role SDLC review of v2.4.0

## Why

The playbook should do what it says, and keep up with how software is built with agents. This requirement carries ADR-0001's rule(s) 6.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | Each AI adapter ships an agent sandbox config (T2/T3 commands denied, egress limited, `.env` and key files unreadable, production read-only, no merge), and the check fails if it's missing or lacks the deny rules (BP-07) | Sandbox-config guard test; check by hand in a real session | — |
| AC-2 | `core/engineering/ai-features.md` exists: versioned model and prompt config, an eval set in the check, untrusted output, least-privilege tools, token caps, a kill switch (BP-01) | Validator lists it; review | — |
| AC-3 | The PR SOP has a review-depth-by-tier table, and a no-secrets CI job fails a ready PR without a REQ or ADR link and a diff-only result (BP-09) | PR-body job test | — |
| AC-4 | A PR over about 400 changed lines says why; refactors go in their own PR; the status report flags branches older than two working days (BP-10) | Review of the SOP and the **status-report** skill | — |
| AC-5 | `docs/flags.md` records each release toggle with an expiry, and an expired flag fails the check (BP-11) | Flag guard test | — |
| AC-6 | Changed-line mutation runs on pure-logic modules (required on Advanced), and parsers of untrusted input have a property test (BP-14) | Adapter step; **test-generation** skill text | — |
| AC-7 | `workflows.test` fails on untrusted expressions in `run:`, requires `persist-credentials: false` in jobs that don't push, and limits `id-token: write` (BP-20) | Workflows test with bad fixtures | — |
| AC-8 | Release publishes signed provenance for every artifact, the `.skill` files included, and the AI adapters verify it before installing (BP-21) | Release workflow test; check by hand | — |

## Security acceptance criteria

Covered by the criteria above, which change guards, the release gate and agent permissions; each new guard is checked by the security reviewer in its pull request's diff-only review.

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-0001, rule(s) 6 |
| Pull requests | — |
| Tests | — |
