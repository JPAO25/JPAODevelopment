# {{PROJECT}} lessons

One row per lesson. A lesson without a guard repeats, so every row names the test, check, template field or skill step that now stops it, with a failing example that proves the guard works. Reviewed two weeks after it's written; a lesson that recurs after its guard moves to **Did not hold**, and its guard is redesigned.

**Owner:** {{OWNER}}. **Last reviewed:** YYYY-MM-DD.

## Holding

| ID | What happened | The rule | Guard (and its failing example) | Review by | Hits since |
|---|---|---|---|---|---|
| LL-01 | {{e.g. a test passed against a stand-in, but the real service rejected the call}} | {{a fake passes what the real thing fails}} | {{a check by hand per decision; `docs/adr/verify-by-hand.md`}} | YYYY-MM-DD | 0 |

## Did not hold

| ID | Recurred (dates) | Why the guard missed it | New guard |
|---|---|---|---|
