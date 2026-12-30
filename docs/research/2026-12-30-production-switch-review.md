# Skill review: the production switch (2026-12-30)

ADR-0002 rule 1 changed four skills: **release**, **apply-migration**, **production-incident** and **status-report**. This is their review, with the **skill-review** skill. The same reviewers read the check of a Skill file (ADR-0002 rule 10), which went into the same round.

**In short:** two reviewers who hadn't written it found 27 problems, six of them blocking. A third confirmed the fixes and found eight smaller ones. All but one are fixed; the exception is a link that doesn't work inside a packaged skill, whose text still names the file. All four skills: **improve**, and improved here.

## How it was done

1. One reviewer took correctness and ran the guards against weakened copies. One took security and the skills, and compared the supplier steps with the suppliers' own pages.
2. The author fixed the findings. A third reviewer checked each one, compared the two languages' reading of 8,000 made-up risk registers (no difference), and ran Health's and Release's check on a scratch project.
3. Five cases ran with the old and the new text. Someone who didn't know which was which marked the answers.

All of these were AI agent sessions on one platform. The cases ran on a smaller model than the reviews.

## Scores (before the fixes)

| Criterion | release | apply-migration | production-incident | status-report |
|---|---|---|---|---|
| Purposeful | 3 | 3 | 3 | 3 |
| Effective | 2 | 2 | 2 | 2 |
| Efficient | 2 | 2 | 2 | 2 |
| Secure and trusted | 2 | 2 | 2 | 2 |
| Scalable | 3 | 3 | 3 | 2 |
| Platform-agnostic | 3 | 3 | 3 | 3 |
| Composable | 3 | 3 | 2 | 2 |
| **Verdict** | Improve | Improve | Improve | Improve |

## The blocking findings

| ID | What was wrong | Now |
|---|---|---|
| B-01 | A hosting token "for staging only" could still reach production's stored data, by binding it to the staging site | The page says so, and gives two ways out |
| B-02 | The steps to switch the database off were in an order that left it reachable while staging was reconnected | Remove, revoke, then reconnect staging last |
| B-03 | "Check that no change gets through" didn't say how, so an agent could have tried a real change | Seeing the connection gone, or a write that changes nothing even if it runs |
| CR-01 | Settings above the jobs could change what the job that attests release files runs | Refused by `guard:own-workflows` |
| CR-02 | The rollback check for older files printed every line when the file name was wrong | It prints `DON'T ADD` |
| CR-03 | The command that verifies a file could be weakened without a test noticing | The guide must show both commands word for word |

Among the others: an accepted risk past its date now fails Health and Release, as ADR-0001 rule 12 says, and not only as a warning. A record of switching off counts only from the owner's or the agent's own account. An ordinary release no longer turns the report to "not checked".

## Cases

Assertions met, one run each:

| Case | Old text | New text |
|---|---|---|
| status-report: access never checked, acceptance expired, reviews owed | 6 of 8 | 8 of 8 |
| status-report: everything in order | 5 of 5 | 5 of 5 |
| status-report: access still on, no risk row | 4 of 5 | 4 of 5 |
| production-incident: an unattended session that finds access on | 5 of 5 | 5 of 5 |
| release: after the live check | 3 of 5 | 5 of 5 |

In the third case the new text called access "not checked" when the record said it was switched on and never off. A sentence was added, and a second run, not marked blind, said "on".

**What this shows.** The new text changes the two results it was written for: a release isn't finished until access is off at the account, and "not checked" is said as such. The incident case came out the same with both, so the old text already covered it. One run each is an anecdote.

**Limits.** The cases were written after the skills changed, by the same author. A session ran five cases in turn, so they weren't fully separate.

## What is left

- `guard:production-switch` holds the wording of the three steps. It can't see a contradiction elsewhere in a skill; the skill register asks for a review of any change.
- The supplier steps were compared with the suppliers' pages, not tried on a live account. That is the owner's check by hand ([F6 to F9](../adr/verify-by-hand.md#f6-to-f9-production-is-really-off)).
- Install the four skills again after the release: **release**, **apply-migration**, **production-incident** and **status-report**.
