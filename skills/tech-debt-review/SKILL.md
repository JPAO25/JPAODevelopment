---
name: tech-debt-review
description: "Find, rank and plan technical debt: what's worse than the standard, what each item costs to keep, the smallest fix, and the order to pay it back, with the debt register brought up to date. Use when changes in an area keep getting slower, before planning a quarter, or when asked what to refactor."
---

# Technical debt review

Finds the shortcuts that cost the most to keep, and turns them into small, ordered work. The standard is `core/engineering/technical-debt.md`; the register is the project's `docs/tech-debt.md`.

## Steps

1. **Review the register first.** No register yet? Start one from the project's template. Every row past its review date is removed if it's already fixed, re-dated with a reason, or proposed as an exception. Every row still listed is checked against the code: is it still true?
2. **Find new candidates from evidence**, not taste:
   - **churn**: the files changed most often in the last three months, from the history. A shallow clone gives a wrong answer without saying so: check the history reaches back that far, fetch more if not, and state the period;
   - **pain**: pull requests in an area that took longest, or were reopened;
   - **failures**: flaky tests, recurring incidents, manual steps in runbooks;
   - **drift**: code that breaks a standard (`core/engineering/`), duplicated logic, unpinned or outdated dependencies, a language, framework or dependency that no longer fits what the product does, and unused code. Call code unused only on the four proofs in the **code-review** skill;
   - **missing proof**: acceptance criteria with no test.
3. **Price each item by the cost of keeping it**: touches in the last quarter times drag per touch (1 a few minutes, 2 hours or a review round, 3 a defect or a blocked change), with the evidence for each. Debt in a file nobody changes is cheap, whatever it looks like.
4. **Name the smallest fix** for each, and whether it fits beside feature work in the same area or needs its own pull request. A rewrite needs an ADR.
5. **Rank** by cost of keeping it, then by size of the fix. Security debt goes to the risk register instead, with its severity.
6. **Update the register**: new rows with a proposed owner and review date, fixed rows removed with the pull request that fixed them, all in one draft pull request. Its merge is the owner's acceptance; an ID is never reused, so take the next one after the highest the register's history has held.

## Output

The updated `docs/tech-debt.md`, and a short report in that pull request's body, or in `docs/research/<date>-tech-debt.md` when it's part of a health assessment: the top five items with their cost and fix, what was paid back since the last review, and which items to schedule, under **Needs you**.

## Guardrails

Review and record only; fixes are separate pull requests. Never rank by how much you'd like to rewrite something. Removing anything needs the owner's go-ahead.
