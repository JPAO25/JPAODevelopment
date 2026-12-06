# Delivery record

What each decision became: the pull requests that built it, the tests that cover it, and what was checked by hand. The **close-out** skill keeps it current; the shape is in `docs/templates/delivery-record.md`.

**Statuses:** Accepted → Implemented (merged and tested, not yet checked against the real thing) → Verified (its checklist in [the hand-check list](verify-by-hand.md) passed) → Complete.

| ADR | Decision | Accepted | Built in | Tests | Checked by hand | Status |
|---|---|---|---|---|---|---|
| [0001](0001-bot-safety-baseline.md) | The bot's safety baseline | {{TODAY}} | The scaffold | `tests/bot.test.mjs`, `tests/workflows.test.mjs` | Not needed: every rule is a test |

## Known limits carried forward

| ADR | Limit |
|---|---|

## Follow-ups delivered

| Date | ADR | What | Tests |
|---|---|---|---|

## Open questions

- None yet.
