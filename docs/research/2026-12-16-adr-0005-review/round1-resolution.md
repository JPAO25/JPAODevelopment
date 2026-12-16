# ADR-0005 round 1 resolution

All 16 findings are **Accepted** in the [proposed design revisions](design-clarification.md). Section numbers below refer to that document. Blockers await independent re-review. These are proposed proof obligations, with no change to owner decisions or implementation status.

| Finding | Outcome | Section | Required proof |
|---|---|---|---|
| DEV-01 | Accepted | §1 | AC-4/12. Introduce each signal alone and later. Expect explained Advanced and approval before promotion. |
| DEV-02 | Accepted | §4 | AC-7/9/13. Reverse providers and occupy a shared path. Expect identical plans, preserved bytes and pending upgrade until resolved. |
| DEV-03 | Accepted | §1 | AC-3/11. Compare local-only with and without protected owner proof against denied hosted access. Only the first can satisfy the local rule. |
| DB-01 | Accepted | §4 | AC-1/7/13. Round-trip blank, mixed and last-release records twice through real readers. Check preserved fields, no invented providers or second diff and zero writes for unknown formats. |
| DB-02 | Accepted | §5 | AC-7/11. Block matching but behind databases, changed migration content and proof from another component or environment. Count zero migration calls during initialization. |
| DB-03 | Accepted | §5 | AC-11. Reject impossible dates, next-day expiry, cross-component reuse and ambiguous legacy exceptions. |
| SEC-01 | Accepted | §2 | SEC-1, AC-11/12. Tamper with records and proof, replay approval or change inputs. Expect no unauthorized write, downgrade or readiness. |
| SEC-02 | Accepted | §3 | SEC-1/2. Marker script stays idle through baseline setup. Approved execution gets no synthetic host token. Omitting a mandatory guard fails. |
| SEC-03 | Accepted | §7 | SEC-2/3. Unapproved suppliers receive no requests. Redirects and destination changes get no follow-up. Check unverified state and clean logs. |
| SEC-04 | Accepted | §3 | SEC-1. Replace bundle and adjacent metadata, alias paths or swap links after preview. Expect no untrusted execution or out-of-scope access. |
| SRE-01 | Accepted | §6 | AC-11/13, SEC-1–3. Stall checks and exhaust discovery and host limits using counters and a fake clock. Assert bounded termination, actionable gaps, no further writes and blocked readiness. |
| SRE-02 | Accepted | §6 | AC-1/13, SEC-2. Kill after a local write and a host commit before acknowledgement. Reconcile without a PR, duplicate writes or lost edits. |
| SRE-03 | Accepted | §7 | AC-10/13. Exercise both PR cases, a filtered trigger and concurrent policy edits. Halt unsafe enforcement or rollback and retain required producers. |
| UX-01 | Accepted | §2 | AC-8, SEC-1. Replay the payment conflict through both paths with redirected input and colour off. Silence, corrections and stale approvals change nothing. Fresh local consent applies only the revised local diff. |
| UX-02 | Accepted | §6 | AC-1/13. Interrupt offline without a commit. Follow the recovery report. Preserve an edited output and unrelated file, requiring explicit consent to delete unchanged outputs. |
| UX-03 | Accepted | §2 | AC-8. Show Foundation alongside a T3 host request in both previews. Require separate owner consent. |

Track security conditions through their build phases and record implementation findings in the risk register. Collect live proof separately under [checklist D](../../adr/verify-by-hand.md#d-adr-0005-initialize-unrelated-repositories).
