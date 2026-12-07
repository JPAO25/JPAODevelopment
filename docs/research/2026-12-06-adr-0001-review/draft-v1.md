# ADR-0001: Close the gaps the five-role SDLC review found, in four batched releases

**Status:** Proposed
**Date:** 2026-12-06
**Deciders:** the owner. Written with Claude.
**Builds on:** the five-role review of v2.4.0 (software developer, cybersecurity, SRE, software architect, cloud), its synthesis *SDLC Best Practices: Five-Role Review of the Playbook (v2.4.0)*, and the batched-release rule in `AGENTS.md`
**Serves:** the Definition of Success (`docs/definition-of-success.md`), items 1, 6 and 9; REQ-001 to REQ-004
**Amended by:** (none yet; dated rows in §15)
**Tracked in:** this pull request

## 1. Context

On 2026-12-06 five reviewers, each in its own session, assessed the playbook at v2.4.0 against current practice. They agreed on seven themes, and 34 practices (BP-01 to BP-34) came out of the synthesis. The reports are kept with the synthesis.

**What's true now:**
- **Strong and enforced:**
  - one check, run the same locally and in CI;
  - workflow hardening as tests;
  - an owner-only Release gated on a staging smoke test and on database fingerprints;
  - decision records that separate Implemented from Verified;
  - guards whose own tests check them.
- **Said to be enforced, but not:**
  - per-test timeouts and the quarantine list (`core/validation.md`);
  - the secret guard, which ships in one of three stacks;
  - `security.test` and `site.test`, which no stack ships;
  - "an open Critical or High blocks Release", which `release.yml` never checks;
  - the layer guard;
  - SRI checks;
  - the "keep staging awake" claim.
- **Missing practices that put data at risk:**
  - nothing makes a migration work with the code before it (expand/contract), yet rollback means releasing an older commit;
  - the database fingerprint covers functions only, not tables, row-level security, policies or grants;
  - there is no backup or restore runbook, and a free-plan production database gets no platform backups.
- **The agent era:**
  - the coding agent is governed by prose: no AI adapter ships a sandbox or permission config;
  - nothing catches invented or brand-new packages, deleted tests or weakened assertions;
  - the owner reviews every diff to the same depth.
- **Out of date:** the playbook cites OWASP Top 10 2021, ASVS without a version, and DORA's old measures.

**What has to stay true:**
- the core and every `SKILL.md` stay tool-free;
- skills stand alone;
- one version for the family;
- work pull requests don't bump the version;
- an upgrade never makes a project change something by hand without a major version.

## 2. Decision

**How the parts interact:**

```mermaid
flowchart LR
  review["Five-role review<br/>34 practices"] --> adr["This ADR<br/>rules 1-10"]
  adr --> a["Release A v2.5<br/>make it true"]
  a --> b["Release B v2.6<br/>agent era"]
  b --> c["Release C v2.7<br/>operate"]
  c --> d["Release D v2.8<br/>architecture"]
  a -.-> proj["Projects upgrade<br/>playbook-drift --apply"]
  b -.-> proj
  c -.-> proj
  d -.-> proj
```

1. **Every "Enforced by" names a check that ships**, in every stack it claims, or says `(stack: <name>)` or `review`. *Enforced by* a new `scripts/validate.py` check, in Release A.
2. **Wrong and outdated claims are fixed before new rules are added.** That covers the eight claims in the synthesis's "Wrong or outdated claims" table. *Enforced by* rule 1's check, and a selftest grep for "OWASP Top 10 (2021)", in Release A.
3. **Data can always be rolled back and restored** (BP-24, BP-25, BP-28):
   - expand/contract migrations;
   - a fingerprint that covers tables, row-level security, policies, grants and extensions;
   - a migration ledger compared with the repo at Release;
   - a backup-and-restore runbook with a dated drill.
   
   *Enforced by* migration, row-level-security and drill-date guards in each stack that has a database, in Release A.
4. **Dependencies and risks gate the work in code** (BP-18, BP-19):
   - exact, existing, minimum-age dependencies with a tech-stack row;
   - lockfile-only installs and a Dependabot cooldown;
   - a machine-readable risk register that the Release workflow runs.
   
   *Enforced by* a dependency guard, an SBOM fix and a risk-register guard, in Release A.
5. **Tests tell the truth, and review looks for agent mistakes** (BP-08, BP-13):
   - per-test timeouts;
   - a quarantine list with expiry;
   - three agent checks in the diff-only prompt: invented APIs, loosened tests and new mocks.
   
   *Enforced by* the scaffolds' check scripts and a quarantine guard, in Release A.
6. **Agents are governed in code, and the owner's review effort goes where it matters** (BP-01, BP-07, BP-09, BP-10, BP-11, BP-14, BP-20, BP-21):
   - an agent sandbox config shipped by each AI adapter;
   - an AI-features standard;
   - review depth by risk tier;
   - release toggles with expiry;
   - changed-line mutation testing;
   - CI hardening the tests check;
   - signed provenance.
   
   *Enforced by* sandbox-config, flag-expiry and PR-body guards and new `workflows.test` checks, in Release B.
7. **Production is watched and recovered by a written practice** (BP-22, BP-26, BP-29 to BP-33):
   - SLOs and an error budget;
   - burn-rate alerting and a monitor that can't fail silently;
   - one incident practice;
   - resilience defaults;
   - identities with expiry;
   - a watch period;
   - an operational readiness review.
   
   *Enforced by* SLO-placeholder, identity-expiry and health-workflow guards, in Release C.
8. **The architecture is checkable** (BP-02 to BP-06, BP-12, BP-15 to BP-17, BP-23, BP-27, BP-34):
   - quality-attribute scenarios;
   - an architecture reviewer;
   - ADRs that come back for review;
   - arc42-lite docs;
   - a layer guard;
   - contract tests;
   - SAST and DAST scans;
   - current standards;
   - platform settings as declared state;
   - measures computed by script.
   
   *Enforced by* layer, QAS-proof, ADR-review-date and contract-test guards, in Release D.
9. **Each group ships as one batched release:** work pull requests add lines under `## Unreleased`, and one release pull request bumps the version, upgrades a project scaffolded from the previous release, and runs its check. *Enforced by* the selftest's changelog check and `AGENTS.md`, "Releasing a playbook version".
10. **Every new guard proves itself:** it ships with a test that feeds it a known-bad input, and is broken on purpose once before merging. *Enforced by* `core/validation.md`, "Writing a new guard test", and the diff-only review of each pull request.

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Ship all 34 practices in one major release** | Rejected: too big to review, and one stuck item would hold back the data-safety fixes |
| **B: One release per practice** | Rejected: it's the per-PR release cadence the owner retired on 2026-12-06 |
| **C: Four batched releases, starting with making existing claims true (chosen)** | Each release is a body of related work; Release A fixes what the playbook already promises, so later releases build on guards that actually ship |
| **D: New skills for each gap** | Rejected for now: the owner asked for SOPs and practices, not more skills. Most gaps are a rule plus a guard in an existing standard |

## 4. Security (against the baseline)

Rules 3, 4 and 6 close the review's P0 security gaps: the agent sandbox, dependency intake, the risk register at Release, and row-level security in the fingerprint. Release A adds no new secrets or hosts. Release B's sandbox config and provenance change what an agent and an installer may do; each gets the security reviewer's check. The agent-era threats are the OWASP Agentic Top 10's ASI02 (tool misuse), ASI03 (identity and privilege abuse) and ASI04 (agentic supply chain).

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| Production database | A migration | Repo → live database | A destructive or unguarded change; no way back | Rule 3: contract header guard, RLS guard, ledger at Release |
| The dependency tree | An agent adding a package | Registry → repo | An invented or compromised package | Rule 4: dependency guard, minimum age, lockfile-only installs |
| `main` and production | The coding agent's tools | Agent session → code host and cloud | Merging, pushing or writing to production without the owner | Rule 6: sandbox config shipped by each AI adapter, checked by a guard |
| The `.skill` files | A playbook release | Release → each owner's agent | A tampered skill bundle | Rule 6: signed provenance, verified before install |

## 5. Privacy

No change to what any project collects. Rule 7's identity inventory lists accounts and machine identities, never secrets.

## 6. Reliability

Release A puts a way back in place before anything else: expand/contract, the full fingerprint and restores. Each release is upgraded on a project scaffolded from the release before it, before it merges. Rolling back a release means a project stays on the previous version: `playbook-drift.mjs` applies nothing until the owner runs `--apply`.

## 7. Accessibility

No change.

## 8. Measures

- Each release closes the practices it lists: the requirement's criteria pass.
- After Release A, `scripts/validate.py` reports zero "Enforced by" references to guards that don't ship.
- After Release C, projects report DORA's five measures from data.

## 9. Consequences

- **More guards, so more first-run failures on upgrade.** Each new guard has a default that keeps existing projects passing, or the release is major and says what to do by hand.
- **The free-plan stack gets stricter** (rule 3): production with user data needs backups or a nightly dump recorded as an exception.
- **Four releases of the owner's review time.** Rule 6 lowers that from Release B on.

## 10. Plan

| Phase | What | Exit condition | Who |
|---|---|---|---|
| 1 | Release A, v2.5: rules 1–5 (BP-08, 13, 18, 19, 24, 25, 28), plus the wrong claims | REQ-001 Done; release PR upgrades a v2.4.0 project | Agent builds; owner merges and releases |
| 2 | Release B, v2.6: rule 6 | REQ-002 Done | Same |
| 3 | Release C, v2.7: rule 7 | REQ-003 Done | Same |
| 4 | Release D, v2.8: rule 8 | REQ-004 Done | Same |
| Last | Check by hand: the sandbox config blocks a T3 command in a real agent session; a restore drill on a real database | Both recorded with dates | Owner |

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1, 2, 3, 4, 5 | REQ-001 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9 | Release A |
| 6 | REQ-002 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8 | Release B |
| 7 | REQ-003 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7 | Release C |
| 8 | REQ-004 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10 | Release D |
| 9 | No requirement: the selftest's changelog check and `AGENTS.md` already enforce it | — | |
| 10 | No requirement: `core/validation.md` and each pull request's diff-only review already require it | — | |

## 12. Reviews

To be filled by the **adr-review** skill.

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|
| | | | |

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | Minimum age for a new dependency? | (a) 14 days (b) 30 days (c) 14 days, and 30 for packages with install scripts | (c): cheap protection against worm-style releases without stalling normal work | (c), accepted as recommended on 2026-12-06 |
| D2 | Version of Release A? | (a) minor, 2.5.0, with every new guard defaulting to pass on existing projects (b) major, 3.0.0, with hand steps | (a): the guards ship with defaults, so no project must change anything by hand | (a), accepted as recommended on 2026-12-06 |
| D3 | Production databases on a free plan? | (a) require a plan with backups (b) allow a nightly dump off the platform, recorded as an expiring exception | (b) for small projects, (a) once there are paying users | (b), accepted as recommended on 2026-12-06 |
| D4 | How is the agent sandbox enforced? | (a) a config file each AI adapter ships, checked by a guard (b) prose only | (a): "a prompt is a suggestion; code is a rule" | |
| D5 | Platform settings as code? | (a) JSON plus a weekly read-only drift check (b) infrastructure-as-code | (a) by default, (b) as an ADR option on the Advanced profile | |
| D6 | Paging: which channel, and which hours are covered? | The owner's phone, by push or SMS; hours to be named | Phone push, with covered hours stated in `AGENTS.md`; needed before Release C | |

## 14. References

- The synthesis: *SDLC Best Practices: Five-Role Review of the Playbook (v2.4.0)*, the owner's Claude doc, with the five reports in its tabs
- `core/process/decisions-and-reviews.md`, `core/process/requirements-and-traceability.md`, `core/validation.md`
- OWASP Top 10:2025, ASVS 5.0, OWASP Agentic Top 10, SLSA v1.1, DORA metrics guide, Google SRE workbook (sources listed in the synthesis)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|
| | | |

## 16. Implementation notes

(None yet.)
