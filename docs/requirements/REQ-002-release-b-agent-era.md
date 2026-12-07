# REQ-002: Release B (v2.6): ADR-0002 decides how agents are governed in code, and how review effort follows risk

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v2.6 (or later; any order after Release A)
**From:** ADR-0001 rule 15, from the five-role SDLC review of v2.4.0 (draft v3, after round 2)
**Depends on:** Release A only (REQ-001: AC-19's diff-only result feeds P-3; AC-20's code-host controls come before the sandbox config)

## Why

Release B's practices need their own decisions (the sandbox mechanism, how AI adapters ship files, provenance), so ADR-0001 names the scope and ADR-0002 decides it. This file holds the scope and the round-1 findings ADR-0002 must answer. When ADR-0002 is accepted, its own requirements replace the provisional criteria below.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | ADR-0002 is accepted before Release B's first build pull request; it decides BP-01, BP-07, BP-09, BP-10, BP-11, BP-14, BP-20 and BP-21; every rule names a guard ID or `review`, follows ADR-0001 rule 3 (inert until opt-in), states its exit cost, and keeps context budgets (ADR-0001 rule 15); Q-1 is answered | ADR-0002's status line and Requirements table; `guard:trace`; `guard:budgets` | — |
| AC-2 | ADR-0002's Reviews or resolution table answers every carried finding below | Review of ADR-0002 | — |

## Provisional scope (re-drafted by ADR-0002)

| ID | Practice | Draft v1 criterion, with round-1 amendments |
|---|---|---|
| P-1 | BP-07 | Each AI adapter that has a config format ships a sandbox config (T2/T3 commands denied, egress limited, `.env` and key files unreadable, production read-only); the config path is a control file (ADR-0001 rule 11); the generic adapter states that the code-host controls apply instead. "No merge" comes from the code host (ADR-0001 rule 11), not the config |
| P-2 | BP-01 | A new `core/engineering/ai-features.md`: versioned model and prompt config, an eval set in the check, untrusted output, least-privilege tools, token caps, a kill switch |
| P-3 | BP-09 | A review-depth-by-tier table; a no-secrets job that fails a ready PR without a REQ or ADR link and a diff-only result; the tier comes from the changed paths, not the body; the body is read through `env` or the API, the job triggers on `edited`, and the body is an attestation, not proof; a PR that removes a test says so |
| P-4 | BP-10 | A PR over about 400 changed lines says why; refactors in their own PR; the status report flags branches older than two working days |
| P-5 | BP-11 | `docs/flags.md` records each release toggle with an expiry; an expired flag follows ADR-0001 rule 12 |
| P-6 | BP-14 | Changed-line mutation on pure-logic modules (required on Advanced), with a job time limit that reports "did not run", never "passed"; property tests for parsers of untrusted input |
| P-7 | BP-20 | `workflows.test` fails on untrusted expressions in `run:`, requires `persist-credentials: false` where a job doesn't push, and limits `id-token: write`; the playbook's own `.github/workflows/` is checked by the same rules in the selftest, and `check-scope.sh` is taken from the base when a PR changes it |
| P-8 | BP-21 | A read-only build job makes `dist/` and SHA-256 sums; a separate publish job attests the digests; immutable releases; the Claude adapter documents a verify step the owner runs before adding skills (a check by hand); v2.4 and v2.5 `.skill` files stay installable without provenance, so a rollback to them isn't blocked |

**Carried findings:** DEV-05 **(blocking)** and ARCH-05 **(blocking)** (AI adapters ship files through `adapters/ai/<id>/files.json`, merged by the shared scaffold and drift engine by `.playbook.json`'s AI adapter; the selftest scaffolds every AI adapter once); SEC-05 (the `.skill` row's test); SEC-06; SEC-07; SEC-08; SEC-10; SEC-E4; SEC-E5; DEV-14; DEV-15; SRE-10 (mutation time limit); SRE-12; ARCH-07 and ARCH-12 for these practices; ARCH-E3. Findings marked **(blocking)** were blocking in ADR-0001's review: ADR-0002 must answer them, and AC-2 isn't Met until their reviewer agrees or the owner decides.

## Questions for ADR-0002

| # | Question | Options | Recommended (draft v1) |
|---|---|---|---|
| Q-1 | How is the agent sandbox enforced? (draft v1's D4) | (a) a config file each AI adapter that has a format ships, checked by a guard, the path a control file (b) prose only | (a): "a prompt is a suggestion; code is a rule" |

## Security acceptance criteria

To be drafted with ADR-0002. P-1, P-3, P-7 and P-8 change agent permissions, the PR gate, workflow tokens and the release supply chain, so each gets security criteria and the security reviewer.

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-0001, rule 15 |
| Pull requests | — |
| Tests | — |
