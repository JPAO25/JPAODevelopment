# REQ-005: Initialize any repository with protections appropriate to its risk

**Status:** Partial (only the check by hand is left): 12 of 14 criteria and SEC-1 and SEC-3 are Met; the live halves of AC-10 and SEC-2, and AC-14, wait on checklist D
**Owner:** the owner. **Charter goal:** [Definition of Success](../definition-of-success.md), items 1–7. **Priority:** Must. **Release:** Unscheduled.
**From:** [ADR-0005](../adr/0005-project-independent-initialization.md), rules 1–9.
**Depends on:** ADR-0005, accepted 2026-12-18 as amended by ADR-0006 and ADR-0007. Live verification requires disposable targets and authorized access.

## Why

An owner can start from a description alone, keep existing work and receive the same protections for equivalent risks across different stacks and agents. The [assessment](../research/2026-12-16-project-independent-initialization.md) supplies examples for the test cases.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | From a verified local bundle with networking disabled, initialize a blank directory without a domain, bot, host, model, sibling checkout or project runtime. The local check passes and no application code is created. | Offline fixture and file manifest comparison | Met: `test_offline` (blank folder, no network, no `src/`; the local check and `validate.py --project` pass) |
| AC-2 | A documentation repository, an unknown language and a library each initialize without an assumed site, database or deployment. Application scaffolding requires a separate choice. | Three fixture diffs and checks | Met: `test_offline` (blank); `engine/tests/reference.py` cases `unknown`, `large` (documentation only) and `mixed` (libraries) recommend no site or database without a signal |
| AC-3 | All current gates map to control IDs or an explicit reviewed applicability rule. The three displayed names round-trip to existing IDs. Higher profiles preserve lower obligations. Profile changes grant no extra T0–T3 authority. | Profile schema, matrix comparison and permission tests | Met: `test_profile_coverage`; every tier keeps the lower tiers' controls (`engine/src/policy.rs`); plans always carry authority T1, whatever the tier |
| AC-4 | All examples in the report return the stated minimum and reason. Equivalent facts in different languages produce the same decision. Unknown technology never reduces the risk floor. | Table-driven policy tests with a fixed version | Met: `test_policy` (12 report examples) and the `unicode` reference case. `test_policy_languages` gives each example, and card payments, in Spanish, French, Portuguese, German and Italian: the same tier and reasons as in English, and a question where English would settle on low risk. It goes by known words, not meaning. In any other language it asks, unless the text also has an English low-risk word such as "offline" or "prototype" (a known limit; `--fact` works in any language) |
| AC-5 | Conflicts show their sources, confidence and a material question. Descriptive text cannot grant approval. Without a model the same normalized input yields the same plan. | Contradictory inputs and model-free replay | Met: `test_stale_plan` (text never approves, only the exact plan ID); questions and confidence in every assessment; `reference.py` replays 140 cases with identical results |
| AC-6 | Initialize unrelated targets in either order using one installation. No path, name, identity, configuration, exception or record from the first appears in the second. | Compare each result with a clean isolated run, including synthetic markers | Met: `test_preserve_and_isolate` (a private marker from one target never appears in another's plan or receipt) |
| AC-7 | A mixed repository resolves independent checks per component, keeps the highest shared minimum and identifies uncovered controls for unsupported components. | Mixed-stack fixture with a missing provider | Met: `test_mixed` (per-component controls, highest shared minimum, unsupported component deferred) |
| AC-8 | CLI and agent previews agree on version, target, profile, files, permissions, external settings, deferrals and rollback. A declined preview leaves local and external state unchanged. | Compare structured output, working trees and recorded adapter calls | Met: the installer screens and agents call the same engine (`terminal` `TestInstall`, `TestInteractive`); declined previews write nothing (`test_offline`, `test_policy`) |
| AC-9 | Adoption preserves custom CI, project instructions and seed files. Conflicts are shown. An identical rerun produces no file diff or remote write. | Before and after hashes, request counts and repeat run | Met: `test_preserve_and_isolate`, `test_unsupported_and_occupied`, `test_legacy_is_preserved`; a repeat `init` plans no changes (`test_offline`) |
| AC-10 | On a fresh host, establish an initial revision by an authorized owner if needed. Verify the check runs before requiring it on the actual default branch. Preserve stronger rules. Denied access and unsupported features remain visible. | Host simulations and checklist D | Partial: Rust `host::tests` with a simulated GitHub (no rule before a successful run, additive only, read-back, interrupted write, changed state). A live host run is checklist D |
| AC-11 | Plain text and structured output agree on installation and release readiness. Missing, stale, failed, deferred or incomplete required proof blocks readiness. An absent capability needs evidence. A permitted exception names its owner and expiry and never displays as verified. | Positive and negative status fixtures, including an expired exception | Met: `test_evidence` (missing, stale, failed and exception evidence block release; the release decision is the protected production environment) |
| AC-12 | New authentication or sensitive processing prompts reassessment, a promotion diff and approval. Removing a signal alone never lowers a tier or drops a guard. | Evolving repository fixtures and refusal cases | Met: `test_evolution`, `test_recheck_advanced_signals` |
| AC-13 | Upgrade from the last release with edited sync files, seeds, exceptions and opt-ins. Preserve edits, report conflicts as pending, resume safely after interruption and demonstrate rollback without undoing unrelated changes. | Extend upgrade tests and inject local and remote failures | Met: `guard:upgrade` upgrades every stack from v3.0.0 with edits, conflicts left pending and checks passing; `test_recovery`, `test_resume_requires_safe_inputs_and_final_validation`, `test_install_and_rollback`, Rust `interrupted_host` |
| AC-14 | Independent cold starts on two AI platforms and a model-free run agree on risk and controls for the same normalized inputs. A real restricted host run reports unverified protections honestly. | Owner's dated [checklist D](../adr/verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories) and trial records | Pending: the owner's checklist D and two-platform cold-start trial |

## Security acceptance criteria

| ID | Who may and may not | Input accepted and refused | Limits per caller | Data stored, how long, who reads it | Sent outside, to whom | When it fails | Proof |
|---|---|---|---|---|---|---|---|
| SEC-1 | Owner authorizes changes. Project text cannot. | Refuse changed plans, targets or revisions, invalid bundle integrity, path escapes and symlink escapes. Discovery runs no project code. | One reviewed target and bounded traversal per plan | Approved record in target history, visible to repository readers | None during local discovery | Stop before writing | Tampered plan, hostile fixture and filesystem boundary tests |
| SEC-2 | Only the approved adapter using scoped rights | Exact host, repository and settings diff. Refuse broader or changed scope. | Bounded calls and timeouts, no blind write retry | Redacted change evidence retained by owner for rollback | Only authorized requests to the chosen host | Report partial state and read back before resume | Request log, denial and timeout fixtures, checklist D |
| SEC-3 | Local reader within the selected project | Only necessary facts, no credentials or raw prompts | Bound file count and size. Report truncation. | Relative evidence references in project history, temporary inventory discarded per run | No engine telemetry or upload of source for analysis | Flag missing proof without leaking content | Synthetic secret markers, log checks and offline run |

**Evidence for the security criteria:**
- **SEC-1, Met:** `test_stale_plan`, `test_secret_and_symlink`, `test_revision_and_modes`, `test_candidate_never_executes_its_own_checker`; resume refuses a different engine build (`test_resume_requires_safe_inputs_and_final_validation`).
- **SEC-2, Partial:** Rust `host::tests` (exact repository, no redirects, at most 20 calls, no blind retry, read-back after an interrupted write). A live run with scoped rights is checklist D.
- **SEC-3, Met:** `test_secret_redaction`, `test_scan_bound`, `test_final_read_budget`; no network outside the two GitHub commands (`test_offline`).

## Ready to start (Definition of Ready)

- [x] One owner, explicit proofs and security criteria.
- [x] Work divided by [ADR-0005 §10](../adr/0005-project-independent-initialization.md#10-plan). Split phases into reviewable tasks before coding.
- [x] Independent reviews resolved and owner decisions recorded (ADR-0005 §12 and §13).
- [x] Owner accepts the ADR and criteria (2026-12-18). Confirm live prerequisites before checklist D.

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0005](../adr/0005-project-independent-initialization.md), rules 1–9 |
| Pull requests | #31 (proposal), #32 (build); reshaped by #51, #52 and #54 |
| Tests | [`jpao` suite](../../scripts/test_portable.py), [recorded reference](../../engine/tests/reference.py), Rust unit tests in `engine/src`, and the [review record](../research/2026-12-16-adr-0005-review/README.md). Checklist D is pending. |
| Depends on | ADR-0005 (accepted), ADR-0006, ADR-0007 |
