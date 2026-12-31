# Delivery record

What each decision became: the pull requests that built it, the tests that cover it, and what was checked by hand. An ADR's status line says where it stands; this page shows the evidence. The **close-out** skill keeps it current.

**Statuses:** Accepted (the owner approved it) → Implemented (merged and tested, not yet checked against the real thing) → Verified (its checklist in [the hand-check list](verify-by-hand.md) passed) → Complete (nothing left to build).

| ADR | Decision | Accepted | Built in | Tests | Checked by hand | Status |
|---|---|---|---|---|---|---|
| [0001](0001-sdlc-practices-from-five-role-review.md) | Close the five-role review's gaps: Release A now (rules 1–15), Releases B to D in their own ADRs | 2026-12-06 | Release A, shipped as **v3.0.0**: #19 (guard IDs), #20 (opt-ins, control files), #21 (database), #22 (backups, Health, dated guards), #23 (risk gate), #24 (dependencies), #25 and #26 (tests), #27 (release), #28 (sweep) | `scripts/test_guards.py`, `scripts/selftest.sh` (`guard:wrong-claims`, `guard:upgrade`, `guard:fingerprint-sql`, `guard:trace`), and in each stack: `opt-in`, `control-files`, `migrations`, `release-check`, `dated`, `risk-register`, `dependencies`, `quarantine`, `workflows` | Not yet: [checklists A, B and C](verify-by-hand.md) | Accepted. Release A built and released; REQ-001 Partial (AC-20 and AC-26 wait on checklist A). Phases 2 and 3 (ADR-0002 to ADR-0004, Releases B to D): ADR-0002 and ADR-0004 are accepted and being built |
| [0002](0002-agent-limits-in-code.md) | Agent limits: what an agent can reach, then its config, then the code host | 2026-12-30 | Step 1: #70, #73. Step 2 (rule 9, workflow hardening): #76. Step 3 (rule 10, checking a Skill file): #78. Step 4 (rule 1, the production switch): #78. Step 5 (rules 2 and 3, the agent's settings): #80. Step 7 (rules 4, 6, 7 and 8, standards and release toggles): #82. Step 6 (rule 5, the review record): #86 | `guard:workflows` and `guard:own-workflows` on 115 shared cases, `guard:production-switch`, `guard:dated`, `guard:upgrade`, `guard:agent-limits`, `guard:pr-record`, `scripts/test_own_workflows.py`, `scripts/test_agent_config.py`. [REQ-007](../requirements/REQ-007-agent-reach-and-change.md), [REQ-008](../requirements/REQ-008-reviewed-and-healthy-work.md) | Not yet | Accepted |
| [0004](0004-checkable-architecture.md) | Make the architecture checkable, compare platform settings with what's declared, and compute the measures (Release D) | 2026-12-30 | Part 1 (rules 1 to 6): #79. Part 2 (rules 7 to 10): #81. Part 3 (rules 11 to 14): #85 | `guard:layers`, `guard:tech-stack`, `guard:contract-examples`, `guard:static-analysis`, `guard:sast-rules`, `guard:platform-drift`, `guard:measures`, `guard:health-fails-loud`, `guard:dated`, `guard:adr-trace`, `guard:opt-in`, `guard:control-files`, `guard:workflows`, `guard:upgrade`. [REQ-009](../requirements/REQ-009-checkable-architecture.md), [REQ-010](../requirements/REQ-010-contracts-and-scans.md), [REQ-011](../requirements/REQ-011-settings-and-measures.md) | [Checklist G](verify-by-hand.md#g-adr-0004-platform-settings-on-the-real-code-host) pending | Accepted; REQ-004, REQ-009, REQ-010 and REQ-011 Open |
| [0005](0005-project-independent-initialization.md) | Project-independent initialization and risk-based protections | 2026-12-18 (amended by 0006 and 0007) | #32; reshaped in #51, #52, #54; AC-4 finished in the close-out | [REQ-005](../requirements/REQ-005-project-independent-initialization.md): 12 of 14 criteria Met; AC-10's live half and AC-14 wait on the check by hand | [Checklist D](verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories) pending | Implemented |
| [0006](0006-rust-engine.md) | Move the Playbook Engine to Rust; one `jpao` program with the Go installer | 2026-12-17, revised 2026-12-18 | #52 (port), #54 (one program, Python engine removed), #61 (dependencies) | `engine/tests/reference.py` (140 recorded cases), Rust unit tests, `scripts/test_portable.py`, `terminal` tests; CI on Linux and macOS | Not yet: [checklist E](verify-by-hand.md#e-adr-0006-and-adr-0007-download-jpao-install-protect-and-undo), after the first `jpao` release | Implemented; REQ-006 Partial (AC-1, AC-4 wait on the release) |
| [0007](0007-owner-onboarding.md) | Install with an explicit confirmation; no owner signing | 2026-12-18 | #51, #52 | `scripts/test_portable.py`, `terminal` tests, Rust `host::tests` | Not yet: [checklist E](verify-by-hand.md#e-adr-0006-and-adr-0007-download-jpao-install-protect-and-undo) | Implemented |
| [0008](0008-governed-skills.md) | Skills are reviewed, benchmarked and registered | 2026-12-30 | #67 (code-review, skill-review, the register), #68 (release and rollback), #69 (consistency sweep, financial role), #70 (the remaining findings) | `guard:skill-register`, `guard:front-matter`, `scripts/test_guards.py`; [the assessment and its benchmark](../research/2026-12-30-skill-assessment/README.md) | Nothing to check by hand | Implemented; [REQ-012](../requirements/REQ-012-governed-skills.md) Done |

ADR-0002 decides Release B and ADR-0004 Release D; ADR-0003 is reserved for Release C ([ADR-0001](0001-sdlc-practices-from-five-role-review.md), §2 and §10). Their requirements are REQ-002 to REQ-004. **ADR-0003 (Release C, operate) is deferred by the owner since 2026-12-30**, with no date. Later decisions take the next free number.

## Known limits carried forward

A limit is not a regression. Rewrite a row when a later PR removes the limit; don't leave it stale.

| ADR | Limit |
|---|---|
| 0001 | **Node's time limit is per test file.** A hang names the file, not the test (Python names the test). An existing Node project's own `check` only warns until it adds `--test-timeout` |
| 0001 | **Existing projects opt in by hand.** Each new guard stays off in an upgraded project until its key is set. From v4.0.0 a key that isn't set fails the check, unless an exception of up to 90 days covers it |
| 0001 | **`guard:fingerprint-sql` runs only where Postgres 16 is available.** Check installs Postgres and requires the step only when the database templates change. Elsewhere it says it did not run |
| 0001 | **The pre-apply check is a step someone runs**, not automation. It stops a contract migration applied too early, and under the dump exception one with no fresh dump |
| 0001 | **A Node test opts in to quarantine itself** (`quarantined(file, name)`). Python's runner skips listed tests by itself |
| 0002 | **High risk, accepted by the owner until 2027-01-29 (D4):** in this repository an agent can act as the owner's GitHub account, so only an instruction stops it merging or pressing Release. Closes when the agent's own account passes its hand check. Until then the owner reads each release's changes before a project upgrades |
| 0002 | **The workflow guard reads a plain subset of YAML.** Anything else fails as unreadable, even when it is harmless. It judges a workflow's text: it doesn't follow a script, an action or a workflow it calls, or an actor's name copied to another variable |
| 0002 | **The agent's settings aren't a security boundary,** and hold only where the platform enforces them. In a hosted Claude Code session the rules apply but the sandbox doesn't; an untrusted Codex project loads none. No live session has tried them yet (hand checks F10 to F16). The check trusts the record in `.playbook.json` for what was shipped; that file is the owner's to review |
| 0004 | **`guard:layers` keeps honest code tidy; it isn't a security boundary.** It doesn't read scripts inside HTML or component files, or follow a file started as a worker |
| 0004 | **The code scan finds risky patterns, not every hole.** It doesn't read SQL or scripts inside HTML, or follow a value through the program |
| 0004 | **The settings comparison sees what a read-only token sees.** Who may bypass a ruleset, workflow permissions, environments and who can write are checked by hand every 92 days. It reports; once "Protect main" itself is weakened, a red check no longer stops a merge |
| 0004 | **The rework rate misses a fix shipped after its incident was closed,** and prints that beside it |
| 0006 | **Linux and macOS only.** Windows is a later, separate decision |
| 0006 | **The macOS Intel build is cross-compiled** on Apple silicon and isn't run before release; the three native builds are |
| 0006 | **Projects still need Python** for their checker (`.playbook/check.py`) and its CI workflow |
| 0006 | **Release binaries aren't notarized by Apple.** Users verify the GitHub attestation and may need to allow the first run in macOS settings |
| 0005 | **Descriptions are understood in six languages:** English, Spanish, French, Portuguese, German and Italian, by known words, not meaning. In any other language it asks, unless the text also has an English low-risk word such as "offline" or "prototype". Project files are read in English only, as the project's own checker does. `--fact` works in any language |
| 0007 | **A program running as the user can confirm a plan too.** Accepted: the gate for shared code is GitHub review, required checks and the owner's merge |
| 0001 | **The playbook's own Check workflow** doesn't run `guard:fingerprint-sql` on changes outside the database templates |

## Follow-ups delivered

Newest first. Each row closes an ADR action or plan phase.

| Date | ADR | What | Tests |
|---|---|---|---|
| 2026-12-30 | 0005 | **Closed out as Implemented:** project descriptions in five more languages (REQ-005 AC-4) | `test_policy_languages`, `check::tests::words`; the 140 recorded cases unchanged |
| 2026-12-30 | 0001 | **Release C deferred by the owner.** ADR-0003 isn't drafted; ADR-0002 and ADR-0004 go ahead | `guard:trace` |
| 2026-12-18 | 0006, 0007 | **Dependencies** (#61, #59): `sha2` 0.11, bubbletea 1.3.11, lipgloss 1.1.1, setup-go 7.1; Dependabot covers cargo and gomod | Reference cases unchanged; CI on Linux and macOS |
| 2026-12-18 | 0005 | **Accepted as built and amended** (#60); REQ-005 evidence recorded | `guard:links`, `guard:contracts` |
| 2026-12-18 | 0001, 0005 | **Baseline cleanup** (#56): 137 template copies to 50 shared files; stale research removed | Scaffolds byte-identical; `guard:upgrade` from v3.0.0; new duplicate and orphan guards |
| 2026-12-18 | 0006 | **One `jpao` program; Python engine removed** (#54); sweep (#55) | 140 recorded cases through the release binary; W-13, W-14 |
| 2026-12-18 | 0006, 0007 | **Signing dropped; Rust engine** (#51, #52) | Side-by-side comparison with Python on Linux and macOS |
| 2026-12-07 | 0001, phase 1 | **Consistency sweep after v3.0.0** (#28): docs brought up to date; a Release input that doesn't exist removed; every standard listed in `core/README.md` and the project-playbook skill; `guard:upgrade` fixed for the day after a release | `scripts/validate.py` (standards listed), `guard:wrong-claims` W-10, `guard:upgrade` |
| 2026-12-07 | 0001, phase 1 | **Release A shipped as v3.0.0** (#27), not 2.6.0: D7 (a) and the SBOM step are by hand (§15) | `guard:versions`, `guard:upgrade` from v2.5.0 |
| 2026-12-06 to 2026-12-07 | 0001, phase 1 | **Parts A1 to A6** (#19 to #26). Each had a diff-only review before merging, except A6, which merged first; its review's 10 findings were fixed in #26. The reviews of A3 to A6 found 51 problems (14, 8, 8 in 5a, 11 in 5b, and 10), each fixed with a test; A1's and A2's are listed in #19 and #20 | Every scaffold and adopt in `scripts/selftest.sh`: 9 scaffolds, 3 adopts, all passing |

## Open questions

- Should `guard:fingerprint-sql` run on every full Check, at the cost of installing Postgres each time?

## Housekeeping

- 2026-12-18: branches of #51 to #61 merged; `feat/individual-install` still to delete (this session can't delete branches).
