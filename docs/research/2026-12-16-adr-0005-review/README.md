# ADR-0005 design review

The coordinator treated this as high impact because a new installer writes repository controls and can change host settings. Five independent Codex sessions reviewed [ADR-0005](../../adr/0005-project-independent-initialization.md) at `4c149db`. A separate Codex resolver reconciled their findings. The sessions inherited the current model. Exact model IDs were unavailable.

| Role | First review | Revised design |
|---|---|---|
| Developer | [Go with conditions](round1-developer.md) | [Go](round2-developer.md) |
| Database | [Go with conditions](round1-database.md) | [Go](round2-database.md) |
| Security | [Go with conditions](round1-security.md) | [Go](round2-security.md) |
| SRE | [Go with conditions](round1-sre.md) | [Go](round2-sre.md) |
| UI/UX | [Go with conditions](round1-ux.md) | [Go](round2-ux.md) |

All 16 findings have [resolutions](round1-resolution.md). The reviewers accepted the [design clarifications](design-clarification.md) in round two. These verdicts cover design. Implementation proofs and [live checks](../../adr/verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories) remain separate.

## Implementation review

An independent reviewer inspected only the branch diff. Five findings were resolved and re-reviewed to a final **go**. The coordinator ran the tests separately.

| Finding | Resolution | Regression in [the test suite](../../../scripts/test_portable.py) |
|---|---|---|
| Conflicting owner evidence could override a computed result | Refuse any submitted result for the computed check | `test_manual_proof` |
| The proposed branch could provide its own required checker | Run the checker from the base or default branch. Require independent evidence of workflow protection, a docs PR and a draft transition for both enforcement and release readiness. | `test_candidate_never_executes_its_own_checker`, `test_producer_evidence_required`, `test_manual_proof` |
| Growth beyond scan limits could strand recovery | Budget projected writes and let undo run against the receipt's paths | `test_projected_limits_stop_writes`, `test_no_scan_required_to_undo` |
| File modes and linked worktree changes could leave stale proof | Bind modes and block unknown linked revisions | `test_revision_and_modes` |
| A rollback approval could be replayed after resume | Consume an exclusive generation beside the private receipt | `test_recovery_approval_consumed` |

### Verification boundaries

- AC-1–9 and AC-11–13 have local fixtures. The tests use temporary targets and a model-free engine. The upgrade suite exercises the existing stack adapters against the last release. Portable and legacy formats have separate writers.
- AC-10 and SEC-2 use simulated host responses, including denied reads, timeouts after a write, stronger existing rules and successful read-back. The owner must still verify the live protection settings.
- AC-14 and the real-host portion of checklist D remain open. Neither the model-free exercises nor the independent design reviews substitute for real agent cold starts.
- Discovery is bounded. The portable installer supplies baseline checks, policy and proof requirements. It never installs an application runtime, runs arbitrary target tests, deploys services or verifies an external attestation's underlying documents.
- The host adapter uses a fixed HTTPS origin. GitHub settings changes require separate approval. Owner-controlled evidence is a trust boundary. Preserve the external receipts, review records and approval channel outside the target.
