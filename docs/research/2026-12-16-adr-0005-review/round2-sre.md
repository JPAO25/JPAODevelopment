# SRE review of ADR-0005, round 2

## Verdict — go for the revised design

All three [round 1 conditions](round1-sre.md) are resolved in the [design clarification](design-clarification.md). The [resolution table](round1-resolution.md) specifies the tests still needed. This verdict covers design only.

| ID | Verdict | Basis |
|---|---|---|
| SRE-01 | Resolved | §6 bounds work, retries and elapsed time. A fake clock and counters test that exhaustion stops writes and exposes missing proof. |
| SRE-02 | Resolved | §6 requires durable intent before mutation, reconciliation on restart and separately approved rollback without a PR. Tests cover both a local crash and a lost host acknowledgement. |
| SRE-03 | Resolved | §7 requires the exact check on eligible PRs and restoration of the requirement before workflow removal. Tests cover docs, draft transitions, filtered triggers and concurrent edits. |
