# Database re-review of ADR-0005

## Verdict — go

The [clarifications](design-clarification.md) and [planned tests](round1-resolution.md) resolve all three [round-one findings](round1-database.md) at design level.

| ID | Verdict | Basis |
|---|---|---|
| DB-01 | Resolved | §4 updates readers before writers, preserves existing state and refuses unsupported formats. AC-1/7/13 cover two passes through real readers and zero writes for unknown formats. |
| DB-02 | Resolved | §5 binds proof to each control, component, destination, content digest and policy. AC-7/11 reject stale or misapplied evidence and require zero migration calls during initialization. |
| DB-03 | Resolved | §5 requires valid calendar dates and exact scope. AC-11 checks invalid dates, the day after expiry, cross-component reuse and ambiguous legacy scope. |

Implementation and test results remain to be verified in the build PRs.
