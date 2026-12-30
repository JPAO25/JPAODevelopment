---
name: performance-review
description: "Find what makes a product slow, by measuring first, and fix it when asked: budgets, the real numbers against them, the bottleneck with evidence, the smallest change that moves it, and the same measurement after. Use when a page or job is slow, before raising a performance budget, or before a launch expected to bring more load."
---

# Performance review

Speed work that starts from a measurement and ends with one. The standard is `core/engineering/performance.md`; its budgets are in the project's guard settings.

**Two modes.** *Assess* is steps 1 to 3 and the report, and changes nothing; a workflow or a health check that asks for a review means this one. *Fix* is all six steps, for a named problem the owner wants solved.

## Steps

1. **Name what's slow, for whom, and the budget it misses**: the first page's size, the time to a usable page on a mid-range phone, a server response at the 95th percentile, or a job's run time.
2. **Measure the real thing**, the same way each time, and write down how: production's own timings where it records them, read only if the owner approves that access (if it records none, say so, and list the missing signal as a finding), then a reproducible local or staging measurement. For sizes and counts, three runs. For response times, at least 100 requests a run, three runs, reporting the median and the 95th percentile of each.
3. **Find the bottleneck with evidence**: the largest files sent, the slowest query and its plan, the call made once per item instead of once, the work done on every request that could be done ahead of time. A profile or a trace beats a guess.
4. **Choose the smallest change that moves it**, preferring less work over faster work: build ahead, send less, cache, page, add an index, remove a call. Say what it costs (complexity, staleness, memory).
5. **Measure again** the same way, and keep the change only if the before and after runs don't overlap. Record both numbers.
6. **Guard it**: tighten the budget in the guard settings, or add a test that counts the work (queries per request, bytes sent), so it can't creep back. Never a wall-clock test.

## Output

A pull request per change, with before and after numbers, how they were measured, and where (this session, staging or production). For a broad review, `docs/research/<date>-performance-<area>.md` with the budgets, the measurements, the bottlenecks ranked by gain, and the plan.

## Guardrails

No load tests against production without the owner's go-ahead. Raising a budget is the owner's decision: give the number now, what was tried, and the smallest raise that would do. A change that trades correctness or security for speed is refused.
