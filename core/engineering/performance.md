# Performance

Performance is a feature visitors feel before they read a word. It's kept with budgets that fail the check, not with good intentions.

## Rules

1. **Set budgets before optimising**, and keep them in one place: the size of what a visitor downloads first, the time to a usable page on a slow phone connection, and the slowest acceptable server response. Defaults: 150 KB for the first page (before compression), usable in under 2.5 seconds on a mid-range phone, and server responses under 500 ms at the 95th percentile.
2. **The check enforces the size budget** on every change. A change that goes over it either fits again or raises the budget in the same pull request, with a reason the owner accepts.
3. **Measure before changing anything for speed**, the same way, before and after, and write both numbers in the pull request. A guess about what's slow is wrong more often than not.
4. **Do less work rather than faster work**: build ahead of time what can be built ahead of time, send only what the page needs, cache what doesn't change, and page long lists.
5. **No unbounded work per request.** Every query, loop and fetch has a limit (`engineering/api-design.md`, rule 6).
6. **Watch the real thing.** Production's numbers come from production, through the smoke test and the health signal, not from a developer's fast machine.
7. **Tests never depend on the runner's speed** (`validation.md`): count work, not wall-clock time.

## Enforced by

The stack adapter's engineering guard fails when the built first page exceeds the budget in the project's guard settings. The smoke test proves the deployed page loads; time budgets are measured and recorded in the pull request when a change could affect them.
