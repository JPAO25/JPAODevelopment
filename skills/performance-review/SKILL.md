---
name: performance-review
description: Find and fix what makes a product slow, by measuring first: budgets, the real numbers against them, the bottleneck with evidence, the smallest change that moves it, and the same measurement after. Use when a page or job is slow, before raising a performance budget, or before a launch expected to bring more load.
---

# Performance review

Speed work that starts from a measurement and ends with one. The standard is `core/engineering/performance.md`; its budgets are in the project's guard settings.

## Steps

1. **Name what's slow, for whom, and the budget it misses**: the first page's size, the time to a usable page on a mid-range phone, a server response at the 95th percentile, or a job's run time.
2. **Measure the real thing**, the same way each time, and write down how: production's numbers from its smoke and health signals, then a reproducible local or staging measurement. Three runs at least; report the median and the worst.
3. **Find the bottleneck with evidence**: the largest files sent, the slowest query and its plan, the call made once per item instead of once, the work done on every request that could be done ahead of time. A profile or a trace beats a guess.
4. **Choose the smallest change that moves it**, preferring less work over faster work: build ahead, send less, cache, page, add an index, remove a call. Say what it costs (complexity, staleness, memory).
5. **Measure again** the same way, and keep the change only if the number moved past noise. Record both numbers.
6. **Guard it**: tighten the budget in the guard settings, or add a test that counts the work (queries per request, bytes sent), so it can't creep back. Never a wall-clock test.

## Output

A pull request per change, with before and after numbers, how they were measured, and where (this session, staging or production). For a broad review, `docs/research/<date>-performance-<area>.md` with the budgets, the measurements, the bottlenecks ranked by gain, and the plan.

## Guardrails

No load tests against production without the owner's go-ahead. Raising a budget is the owner's decision, with the reason. A change that trades correctness or security for speed is refused.
