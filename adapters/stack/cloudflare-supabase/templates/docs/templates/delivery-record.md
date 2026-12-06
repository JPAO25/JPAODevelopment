# Delivery record

What each decision became: the pull requests that built it, the tests that cover it, and what was checked by hand. An ADR's status line says where it stands; this page shows the evidence. The **close-out** skill keeps it current. Copy this file to `docs/adr/delivery-record.md` if the project doesn't have one yet.

**Statuses:** Accepted (the owner approved it) → Implemented (merged and tested, not yet checked against the real thing) → Verified (its checklist in the hand-check list passed) → Complete (nothing left to build).

| ADR | Decision | Accepted | Built in | Tests | Checked by hand | Status |
|---|---|---|---|---|---|---|
| NNNN, linked to its ADR | … | YYYY-MM-DD | #…, #… | `tests/….test.mjs` | YYYY-MM-DD: what was seen. Or "not yet", linked to its checklist | Implemented |

## Known limits carried forward

A limit is not a regression. Rewrite a row when a later PR removes the limit; don't leave it stale.

| ADR | Limit |
|---|---|
| NNNN | … |

## Follow-ups delivered

Newest first. Each row closes an ADR action or plan phase.

| Date | ADR | What | Tests |
|---|---|---|---|
| YYYY-MM-DD | NNNN, phase N | … (#…) | `tests/….test.mjs` |

## Open questions

- One line each, found while building. The owner decides; record the answer in the ADR.
