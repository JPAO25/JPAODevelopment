# Delivery record

What each decision became: the pull requests that built it, the tests that cover it, and what was checked by hand. An ADR's status line says where it stands; this page shows the evidence. The **close-out** skill keeps it current.

**Statuses:** Accepted (the owner approved it) → Implemented (merged and tested, not yet checked against the real thing) → Verified (its checklist in [the hand-check list](verify-by-hand.md) passed) → Complete (nothing left to build).

| ADR | Decision | Accepted | Built in | Tests | Checked by hand | Status |
|---|---|---|---|---|---|---|
| [0001](0001-sdlc-practices-from-five-role-review.md) | Close the five-role review's gaps: Release A now (rules 1–15), Releases B to D in their own ADRs | 2026-12-06 | Release A, shipped as **v3.0.0**: #19 (guard IDs), #20 (opt-ins, control files), #21 (database), #22 (backups, Health, dated guards), #23 (risk gate), #24 (dependencies), #25 and #26 (tests), #27 (release), #28 (sweep) | `scripts/test_guards.py`, `scripts/selftest.sh` (`guard:wrong-claims`, `guard:upgrade`, `guard:fingerprint-sql`, `guard:trace`), and in each stack: `opt-in`, `control-files`, `migrations`, `release-check`, `dated`, `risk-register`, `dependencies`, `quarantine`, `workflows` | Not yet: [checklists A, B and C](verify-by-hand.md) | Accepted. Release A built and released; REQ-001 Partial (AC-20 and AC-26 wait on checklist A). Phases 2 and 3 (ADR-0002 to ADR-0004, Releases B to D) not started |
| [0005](0005-project-independent-initialization.md) | Project-independent initialization and risk-based protections | 2026-12-18 (amended by 0006 and 0007) | #32; reshaped in #51, #52, #54 | [REQ-005](../requirements/REQ-005-project-independent-initialization.md): 11 of 14 criteria Met, AC-4 and AC-10 Partial | [Checklist D](verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories) pending | Accepted; Partial |
| [0006](0006-rust-engine.md) | Move the Playbook Engine to Rust; one `jpao` program with the Go installer | 2026-12-17, revised 2026-12-18 | #52 (port), #54 (one program, Python engine removed) | `engine/tests/reference.py` (140 recorded cases), Rust unit tests, `scripts/test_portable.py`, `terminal` tests; CI on Linux and macOS | First attested release (REQ-006 AC-1, AC-4) | Accepted; in review |
| [0007](0007-owner-onboarding.md) | Install with an explicit confirmation; no owner signing | 2026-12-18 | #51 | `scripts/test_portable.py`, `terminal` tests, Rust `host::tests` | Install on the owner's sandbox | Accepted; in review |

ADR numbers 0002 to 0004 are reserved for Releases B, C and D ([ADR-0001](0001-sdlc-practices-from-five-role-review.md), §2 and §10); their requirements are REQ-002 to REQ-004. Later decisions take the next free number.

## Known limits carried forward

A limit is not a regression. Rewrite a row when a later PR removes the limit; don't leave it stale.

| ADR | Limit |
|---|---|
| 0001 | **Node's time limit is per test file.** A hang names the file, not the test (Python names the test). An existing Node project's own `check` only warns until it adds `--test-timeout` |
| 0001 | **Existing projects opt in by hand.** Each new guard stays off in an upgraded project until its key is set (`controlFiles`, `migrationGuardsFrom`, `schemaFingerprint`, `productionData`, `dependencyGuard`); the next major release turns them on |
| 0001 | **`guard:fingerprint-sql` runs only where Postgres 16 is available.** Check installs Postgres and requires the step only when the database templates change. Elsewhere it says it did not run |
| 0001 | **The pre-apply check is a step someone runs**, not automation. It stops a contract migration applied too early, and under the dump exception one with no fresh dump |
| 0001 | **A Node test opts in to quarantine itself** (`quarantined(file, name)`). Python's runner skips listed tests by itself |
| 0006 | **Linux and macOS only.** Windows is a later, separate decision |
| 0006 | **The macOS Intel build is cross-compiled** on Apple silicon and isn't run before release; the three native builds are |
| 0006 | **Projects still need Python** for their checker (`.playbook/check.py`) and its CI workflow |
| 0006 | **Release binaries aren't notarized by Apple.** Users verify the GitHub attestation and may need to allow the first run in macOS settings |
| 0007 | **A program running as the user can confirm a plan too.** Accepted: the gate for shared code is GitHub review, required checks and the owner's merge |
| 0001 | **The playbook's own Check workflow** doesn't run `guard:fingerprint-sql` on changes outside the database templates |

## Follow-ups delivered

Newest first. Each row closes an ADR action or plan phase.

| Date | ADR | What | Tests |
|---|---|---|---|
| 2026-12-07 | 0001, phase 1 | **Consistency sweep after v3.0.0** (#28): docs brought up to date; a Release input that doesn't exist removed; every standard listed in `core/README.md` and the project-playbook skill; `guard:upgrade` fixed for the day after a release | `scripts/validate.py` (standards listed), `guard:wrong-claims` W-10, `guard:upgrade` |
| 2026-12-07 | 0001, phase 1 | **Release A shipped as v3.0.0** (#27), not 2.6.0: D7 (a) and the SBOM step are by hand (§15) | `guard:versions`, `guard:upgrade` from v2.5.0 |
| 2026-12-06 to 2026-12-07 | 0001, phase 1 | **Parts A1 to A6** (#19 to #26). Each had a diff-only review before merging, except A6, which merged first; its review's 10 findings were fixed in #26. The reviews of A3 to A6 found 51 problems (14, 8, 8 in 5a, 11 in 5b, and 10), each fixed with a test; A1's and A2's are listed in #19 and #20 | Every scaffold and adopt in `scripts/selftest.sh`: 9 scaffolds, 3 adopts, all passing |

## Open questions

- Should the next major release turn every opt-in on by default for upgraded projects (as `core/process/playbook-versions.md` already says it will), and when?
- Should `guard:fingerprint-sql` run on every full Check, at the cost of installing Postgres each time?
