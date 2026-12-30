---
name: plan-implementation
description: "Plan how to build accepted requirements: the parts that change, the order of pull requests, the tests that prove each, the risks, the rollback, and which steps need an ADR or a review first. Not for a goal with no accepted requirements yet (decompose-requirements). Use after requirements are Ready and before building anything bigger than one small pull request."
---

# Plan an implementation

A short plan a builder can follow without exploring, and a reviewer can check against the code. It's a pointer document: it names files, functions and tests, and leaves the context in the repository.

## Steps

1. **Read what's to be built and the code it touches**. That's accepted requirements, or accepted findings or debt rows that each name their fix and its proof (Levels 3 and 4 of `core/process/context-loading.md`): the files, their callers, their tests. Verify every claim about existing behaviour against the code.
2. **Decide what needs an ADR.** Anything hard to undo (a data model, an outside service, a public interface, a security boundary) gets one first (the **adr-review** skill writes and reviews it). Stop the plan for that part until the owner accepts the ADR, then plan from the accepted text, not the draft.
3. **Write the design-to-build table**, one row per task: what it does, the files it writes, the functions that change, the tests that prove it, and its risk tier (`core/process/roles-and-go-aheads.md`).
4. **Order the pull requests** so each one leaves `main` releasable, migrations come before the code that needs them, and nothing is stacked on an unmerged pull request. Mark which tasks can run in parallel because they touch different files.
5. **Name the rollback** for each step that reaches a live system: the smallest undo, and how to know it worked.
6. **List the risks and unknowns**, each with what would settle it (a spike, a measurement, a question for the owner) and before which step.
7. **Estimate by size, not by hours**: the number of tasks, and which are the largest or least certain.
8. **Say when the plan is wrong.** If building shows a step, a requirement or an ADR can't hold, stop that step, correct the plan in the same pull request, and take a changed requirement or decision back to the owner.

## Output

`docs/plans/<date>-<topic>.md`, linked from the docs index: the goal and the requirements it serves; the design-to-build table; the order, with parallel groups; the rollback per live step; the risks; the questions for the owner. It's current until its last pull request merges; then write "Finished <date>" at the top and leave it as history. On an agent team, the plan becomes the feature brief (`docs/templates/feature-brief.md`) and handoffs point to it.

## Guardrails

No code beyond a throwaway spike, which is deleted or turned into a task. A step that changes security posture, cost or anything visitors see beyond the requirements goes under **Needs you**, with options and a recommendation.
