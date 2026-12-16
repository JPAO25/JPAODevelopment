# REQ-005: Initialize any repository with protections appropriate to its risk

**Status:** Open (branch checks only, pending merged and live evidence)
**Owner:** the owner. **Charter goal:** [Definition of Success](../definition-of-success.md), items 1–7. **Priority:** Must. **Release:** Unscheduled.
**From:** [ADR-0005](../adr/0005-project-independent-initialization.md), rules 1–9.
**Depends on:** owner acceptance of ADR-0005 before implementation. Live verification requires disposable targets and authorized access.

## Why

An owner can start from a description alone, keep existing work and receive the same protections for equivalent risks across different stacks and agents. The [assessment](../research/2026-12-16-project-independent-initialization.md) supplies examples for the test cases.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | From a verified local bundle with networking disabled, initialize a blank directory without a domain, bot, host, model, sibling checkout or project runtime. The local check passes and no application code is created. | Offline fixture and file manifest comparison | — |
| AC-2 | A documentation repository, an unknown language and a library each initialize without an assumed site, database or deployment. Application scaffolding requires a separate choice. | Three fixture diffs and checks | — |
| AC-3 | All current gates map to control IDs or an explicit reviewed applicability rule. The three displayed names round-trip to existing IDs. Higher profiles preserve lower obligations. Profile changes grant no extra T0–T3 authority. | Profile schema, matrix comparison and permission tests | — |
| AC-4 | All examples in the report return the stated minimum and reason. Equivalent facts in different languages produce the same decision. Unknown technology never reduces the risk floor. | Table-driven policy tests with a fixed version | — |
| AC-5 | Conflicts show their sources, confidence and a material question. Descriptive text cannot grant approval. Without a model the same normalized input yields the same plan. | Contradictory inputs and model-free replay | — |
| AC-6 | Initialize unrelated targets in either order using one installation. No path, name, identity, configuration, exception or record from the first appears in the second. | Compare each result with a clean isolated run, including synthetic markers | — |
| AC-7 | A mixed repository resolves independent checks per component, keeps the highest shared minimum and identifies uncovered controls for unsupported components. | Mixed-stack fixture with a missing provider | — |
| AC-8 | CLI and agent previews agree on version, target, profile, files, permissions, external settings, deferrals and rollback. A declined preview leaves local and external state unchanged. | Compare structured output, working trees and recorded adapter calls | — |
| AC-9 | Adoption preserves custom CI, project instructions and seed files. Conflicts are shown. An identical rerun produces no file diff or remote write. | Before and after hashes, request counts and repeat run | — |
| AC-10 | On a fresh host, establish an initial revision by an authorized owner if needed. Verify the check runs before requiring it on the actual default branch. Preserve stronger rules. Denied access and unsupported features remain visible. | Host simulations and checklist D | — |
| AC-11 | Plain text and structured output agree on installation and release readiness. Missing, stale, failed, deferred or incomplete required proof blocks readiness. An absent capability needs evidence. A permitted exception names its owner and expiry and never displays as verified. | Positive and negative status fixtures, including an expired exception | — |
| AC-12 | New authentication or sensitive processing prompts reassessment, a promotion diff and approval. Removing a signal alone never lowers a tier or drops a guard. | Evolving repository fixtures and refusal cases | — |
| AC-13 | Upgrade from the last release with edited sync files, seeds, exceptions and opt-ins. Preserve edits, report conflicts as pending, resume safely after interruption and demonstrate rollback without undoing unrelated changes. | Extend upgrade tests and inject local and remote failures | — |
| AC-14 | Independent cold starts on two AI platforms and a model-free run agree on risk and controls for the same normalized inputs. A real restricted host run reports unverified protections honestly. | Owner's dated [checklist D](../adr/verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories) and trial records | — |

## Security acceptance criteria

| ID | Who may and may not | Input accepted and refused | Limits per caller | Data stored, how long, who reads it | Sent outside, to whom | When it fails | Proof |
|---|---|---|---|---|---|---|---|
| SEC-1 | Owner authorizes changes. Project text cannot. | Refuse changed plans, targets or revisions, invalid bundle integrity, path escapes and symlink escapes. Discovery runs no project code. | One reviewed target and bounded traversal per plan | Approved record in target history, visible to repository readers | None during local discovery | Stop before writing | Tampered plan, hostile fixture and filesystem boundary tests |
| SEC-2 | Only the approved adapter using scoped rights | Exact host, repository and settings diff. Refuse broader or changed scope. | Bounded calls and timeouts, no blind write retry | Redacted change evidence retained by owner for rollback | Only authorized requests to the chosen host | Report partial state and read back before resume | Request log, denial and timeout fixtures, checklist D |
| SEC-3 | Local reader within the selected project | Only necessary facts, no credentials or raw prompts | Bound file count and size. Report truncation. | Relative evidence references in project history, temporary inventory discarded per run | No engine telemetry or upload of source for analysis | Flag missing proof without leaking content | Synthetic secret markers, log checks and offline run |

## Ready to start (Definition of Ready)

- [x] One owner, explicit proofs and security criteria.
- [x] Work divided by [ADR-0005 §10](../adr/0005-project-independent-initialization.md#10-plan). Split phases into reviewable tasks before coding.
- [ ] Independent reviews resolved and owner decisions recorded.
- [ ] Owner accepts the ADR and criteria. Confirm live prerequisites before phase 7.

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0005](../adr/0005-project-independent-initialization.md), rules 1–9 |
| Pull requests | Build branch `feat/project-independent-init` |
| Tests | [Portable tests](../../scripts/test_portable.py) and [review and verification record](../research/2026-12-16-adr-0005-review/README.md). Evidence on the default branch and checklist D remain pending. |
| Depends on | ADR-0005 acceptance |
