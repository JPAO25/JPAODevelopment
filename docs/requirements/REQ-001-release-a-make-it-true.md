# REQ-001: Release A (v2.5): every rule the playbook claims to enforce is enforced, and data can be rolled back and restored

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v2.5
**From:** ADR-0001, from the five-role SDLC review of v2.4.0

## Why

The playbook should do what it says, and keep up with how software is built with agents. This requirement carries ADR-0001's rule(s) 1, 2, 3, 4, 5.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | Every "Enforced by" in `core/` names a check that ships in each stack it claims, or says `(stack: <name>)` or `review`; the secret guard ships in all three stacks (rule 1) | `scripts/validate.py` check, broken once on purpose | — |
| AC-2 | The eight wrong or outdated claims in the synthesis are fixed, including OWASP Top 10:2025 and ASVS 5.0 and the staging keep-awake claim | Selftest grep; review of the release PR | — |
| AC-3 | A migration that drops, renames or narrows a type without a `-- contract:` header fails the check; `apply-migration` and `sdlc.md` state the expand/contract rule (BP-24) | Migration guard test with a bad fixture | — |
| AC-4 | The database fingerprint covers tables, row-level security, policies, grants and extensions; a `create table` without row-level security in the same file fails; Release fails when the ledger is behind the repo (BP-25) | Baseline guard test; `release-check` test | — |
| AC-5 | A backup-and-restore runbook with RPO and RTO ships, and the check fails when the last restore drill is more than 92 days old (BP-28) | Docs guard test with a stale date | — |
| AC-6 | A version range, or a package without a tech-stack row, fails the check; `sbom.mjs` never records a range as exact; installs are lockfile-only with scripts off; Dependabot has a cooldown (BP-18) | Dependency guard test; SBOM test; workflows test | — |
| AC-7 | An open Critical or High, a passed due date or an expired acceptance in the risk register fails the check, and the Release workflow runs that check (BP-19) | Risk-register guard test; workflows test on `release.yml` | — |
| AC-8 | Every check runs with a per-test timeout, and a quarantined test past its expiry, or more than five, fails the check (BP-13) | Scaffold check scripts; quarantine guard test | — |
| AC-9 | The diff-only prompt asks for invented imports or APIs, deleted or loosened tests, and new mocks; a PR that removes a test says so in its body (BP-08) | Review of the **independent-review** skill text | — |

## Security acceptance criteria

Covered by the criteria above, which change guards, the release gate and agent permissions; each new guard is checked by the security reviewer in its pull request's diff-only review.

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-0001, rule(s) 1, 2, 3, 4, 5 |
| Pull requests | — |
| Tests | — |
