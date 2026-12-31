# ADR-0008: Skills are reviewed, benchmarked and registered

**Status:** Implemented (2026-12-30). Accepted by the owner the same day, by merging #67. Built the same day in #67 to #70 ([delivery record](delivery-record.md)). Nothing is left to build or to check by hand. Each skill's next review date is in `skills/register.json`
**Date:** 2026-12-30
**Deciders:** the owner. Written with Claude.
**Amends:** [ADR-0001](0001-sdlc-practices-from-five-role-review.md), option D ("new skills for each gap", rejected for now) and security baseline rule 21 (the edition it names)
**Evidence:** [the 2026-12-30 assessment](../research/2026-12-30-skill-assessment/README.md)

## 1. Context

The owner asked for every skill to be challenged by independent agents, for a code review that goes beyond a diff, and for that assessment to become a repeatable skill. ADR-0001 had put new skills aside.

The assessment found 128 problems in 19 skills. Fourteen front matters weren't valid YAML, two skills told an agent to do something its own contract forbade, and three rollback or release procedures couldn't work. All of it had passed every check, because the checks looked at form and nothing looked at whether a skill works.

## 2. Decision

1. **A code-review skill** takes over pull requests from independent-review, which keeps designs and stated numbers. The reviewer reads the diff first and then the repository, and depth follows risk.
2. **A skill-review skill** makes this assessment repeatable: blind assessors, a benchmark, a separate reviewer, a record.
3. **A register**, `skills/register.json`, says why each skill exists, how it would show it's failing, its last verdict and its next review. The check fails when a skill's text changes without a recorded review. A wording-only edit is recorded with its reason.
4. **Reviews happen on events and on dates**: a defect (one report is enough), a change, a moved standard, every major release, and at most 12 months apart (6 where the skill reaches T2 or T3). A small fix has a short route.
5. **Model runs stay out of the required check.** They cost money and vary. The check only proves the cases are well formed.
6. **An Implemented ADR may have a requirement that waits only on the check by hand**, written `Partial (only the check by hand is left)`. Before, Implemented needed Done, Done needed the hand check, and the hand check came after Implemented.
7. **Baseline rule 21 names the 2026 edition** of the OWASP Top 10 for LLM Applications.

## 3. Options considered

| Option | Decision |
|---|---|
| Fix the skills once, add no process | Rejected: the faults had passed every check, and would again |
| Keep code review as a mode of independent-review | Rejected: it needs its own trigger, and seeing only the diff hides broken callers by design |
| One skill per review question (dependencies, dead code, cost) | Rejected: seven triggers for one job. They're questions in one skill |
| Register without dates (the system assessor's advice) | Rejected: the owner asked for periodic reassessment. Kept light: a passed date warns, and only a release has to clear it |
| Scores tracked over time, a panel, a dashboard | Rejected: nothing would be decided from them yet |
| Split the playbook upgrade out of consistency-sweep | Not now: it gets its own pull request and review instead of its own skill |

## 4. Consequences

- Editing a skill costs one more step. That's the point, and the short route keeps a small fix small.
- High depth means two reviewers for migrations, workflow edits and new dependencies. It costs model time on exactly the changes that hurt most.
- The register relies on honesty: the check can see that a review was recorded, not that it happened. The owner's merge is the gate.
- The first benchmark shows clearer triggers and no measurable gain in review quality from code-review on the one case it ran. If more cases say the same, skill-review should shorten it.

## 5. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-012](../requirements/REQ-012-governed-skills.md) | AC-1, AC-7 | code-review, and the first assessment's fixes |
| 2 | REQ-012 | AC-2 | skill-review |
| 3 | REQ-012 | AC-3 | The register |
| 4 | REQ-012 | AC-4 | When a review is due |
| 5 | REQ-012 | AC-8 | No model in the required check |
| 6 | REQ-012 | AC-5 | The hand-check status |
| 7 | REQ-012 | AC-6 | The baseline's edition |
