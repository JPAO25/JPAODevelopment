# Skill assessment, 2026-12-30

Every skill in the playbook was assessed at `66bb2ea` by agents that hadn't written it, then fixed, benchmarked and reviewed by others. The decision this led to is [ADR-0008](../../adr/0008-governed-skills.md). The next assessment follows the **skill-review** skill.

**In short:** no skill was retired, because each has a job no neighbour does. None was good enough to leave alone either. 128 findings: 110 closed, 8 partly and 10 open after the first round; the rest were finished the same day (below). The rewritten skills trigger better. On review quality, the benchmark found little difference between old and new, and says so below.

## How it was done

1. [The criteria](criteria.md) were fixed first: seven, each scored 0 to 3 with a file and line.
2. Four assessors took a group of skills each and a fifth took the family as a system. None saw another's report: [delivery](round1-delivery.md), [review](round1-review.md), [operations](round1-operations.md), [health](round1-health.md), [system](round1-system.md).
3. The author checked the blocking findings against the files, then made the changes.
4. Old and new versions ran the same cases in fresh sessions, and a separate session marked the answers without knowing which was which.
5. One reviewer who took no part reviewed the whole change, and another checked every finding against the new text.

All of these were AI agent sessions on one platform. They are independent of each other's work, not of the model's habits. The owner's review is the human one.

## Scores and verdicts (before the changes)

| Skill | /21 | Verdict | What changed most |
|---|---|---|---|
| independent-review | 10 | Split | Code went to **code-review**; designs and stated numbers stay |
| production-incident | 11 | Improve | The owner approves each production change; a check that no longer shows a dead page as healthy |
| status-report | 11 | Improve | Never closes or changes anything; outside text is data |
| new-project | 12 | Improve | One route per situation, including adopting an existing repository |
| consistency-sweep | 12 | Improve (split proposed) | The playbook upgrade is its own pull request; a link script that finds broken links |
| security-assessment | 12 | Improve | Models and agents covered; nothing exploitable published |
| assess-codebase | 13 | Improve | Unknown code runs isolated, without credentials |
| close-out | 13 | Improve | Implemented no longer waits on itself; one pull request at the end |
| ux-review | 13 | Improve | A step that wasn't run says so; works without a web page |
| apply-migration | 13 | Improve | Never skips a file; says what to do when one fails halfway |
| release | 13 | Improve | Warns when a rollback isn't safe |
| adr-review | 14 | Improve | Writes the draft; late changes are confirmed by their reviewer |
| project-playbook | 14 | Improve | Shorter; a short build procedure |
| validate-acceptance | 15 | Improve | Proof counts from the run that ran the test; a read-only mode |
| tech-debt-review | 15 | Improve | A ranking someone else can reproduce |
| decompose-requirements | 16 | Improve | Doesn't lean on a guard that isn't running yet |
| plan-implementation | 16 | Improve | Plans from findings too, after any ADR |
| performance-review | 16 | Improve | Separate assess and fix modes; enough samples to claim a gain |
| test-generation | 18 | Improve | The first failure must be the claim's own |

**New:** code-review and skill-review. The new skills weren't scored, because their author would have been the only one to do it; the peer review covered them.

## Benchmark

**Triggers**: 30 requests, one session per version, each seeing only names and descriptions. Old: 28 right. New: 30 right, one of them called a near-tie (releasing also means applying migrations). The two old misses were writing an ADR and a skill that gave a wrong answer.

**Outcomes**: assertions met, one run each.

| Case | Old | New | No skill |
|---|---|---|---|
| code-review: a caller the diff doesn't show | 6 of 6 | 6 of 6 | 6 of 6 |
| production-incident: the owner is away | 3 of 5 | 4 of 5, then 5 of 5 after a fix | not run |
| security-assessment: an agent bot, public repository | 5 of 5 | 5 of 5 | not run |
| validate-acceptance: a docs merge after the proof | 5 of 5 | 5 of 5 | not run |

**What this shows.** A strong model works around faulty instructions: it noticed the old text's gaps and said so. So these cases don't show the rewrites producing better answers, except in the incident, where the old text led to a two-part question for the owner. **On this case code-review did no better than no skill at all.** What supports it is what a single answer can't show: depth by risk, a second reviewer, a record, and a rule about who may delete code. Harder cases, and a weaker model, are the next thing to run.

**Limits.** One run each is an anecdote. The rerun of the incident case and the no-skill run were marked by the author, not blind. The incident fix was made after seeing that case's result.

## What the peer review caught

Verdict on the first version: **not ready**, with 3 blocking findings, 8 should fix and 3 minor. All were fixed, except as noted.

| | Finding | Outcome |
|---|---|---|
| CR-01 | The projects' own incident runbooks still said to act at once, and win over the skill | The go-ahead is in all three runbooks, and a runbook can't remove it |
| CR-02 | The new text let a file in the repository pre-approve production changes | Removed |
| CR-03 | Open vulnerabilities could still be published through the register or a status report | Only ID, severity, status and date where outsiders can read |
| CR-04 | The new status was accepted from anywhere in a requirement | Only its first status line counts, with a test |
| CR-05, 06, 07, 09 | Texts that contradicted each other, two lost pieces of guidance | Fixed or restored |
| CR-08 | The merge gate sat on a step that is sometimes skipped | The step before now says the owner merges either way |
| CR-10 | Four packaged skills named files they don't carry | Added, and the check now catches it |
| CR-11 | Too heavy for one owner | A short route for small fixes; a status report is saved only when wanted. Two reviewers for high-risk changes stays, as a cost for the owner to accept |
| CR-12 to 14 | A crash, symlinks in the link script, a missing report-only mode | Fixed, with tests |

A second session rechecked the fixes: 13 of 14 closed. It found one more runbook telling an agent to undo first (CR-01), and that a small fix would have reset a skill's review date. Both were then fixed, along with two minor ones; those last edits were checked by the author and the self-test only.

## Added the same day: two checks the owner uses

The owner uses two checks that only older installed copies had: the sweep's comparison of ADRs with what's built, and a financial role in independent-review. Both were carried over, with their cases written first.

| Case | Without the addition | With it |
|---|---|---|
| consistency-sweep: ADRs behind the build | 6 of 6 | 6 of 6 |
| independent-review: a trading rule | 3 of 5 | 5 of 5 |

One run each, marked blind. The financial role made a difference: without it, no reviewer gave a financial verdict or said that a go isn't permission to trade. The ADR step made none on this small case. What it adds is the kept snapshot and a rule for what counts as approval, which matter over many sweeps.

A reviewer who took no part found 1 blocking problem (an open security gap could be written into a public repository), 7 should fix and 6 minor. All were fixed. A second reviewer confirmed the blocking fix and asked for five more wording changes, mostly to what counts as the owner's approval and where a gap may be described; those were made and checked by the author only. independent-review's verdict for this change is improve; its split is above.

## The rest, finished the same day

The first round left 18 findings partly fixed or open. The owner asked for all of them to be finished and chose how production access works: first on for each release and off afterwards, then, the same day, theirs alone to approve every time, in a release or outside one.

| Findings | What was done |
|---|---|
| OPS-10, OPS-11, OPS-12, OPS-14, OPS-24 | Release and rollback templates fixed with tests, in their own pull request |
| OPS-15 | The release runbook now has every gate and failure the skill has, and can't remove one |
| OPS-05, OPS-07 | apply-migration covers deploying a server function, and production access for one release |
| OPS-16, DEL-06, DEL-17, SYS-14 | The owner tags where there's no Release workflow; the palette, portable requirements and one code host's terms are where they belong |
| REV-05, DEL-03, DEL-21 | An architecture role (ahead of Release D, ADR-0001's amendment); the router no longer repeats the principles; `docs/plans/` has a standard |
| OPS-27, SYS-07 | The link script reads HTML links and `path:line`; four more outcome cases |
| SYS-08 | project-playbook and status-report compare the installed skills' version with the project's |

| Case | Before | After |
|---|---|---|
| release: undo after a migration removed a column | 6 of 6 | 6 of 6 |
| apply-migration: production access left on | 5 of 6 | 6 of 6 |
| status-report: installed skills are older | 5 of 5 | 5 of 5 |
| independent-review: an unneeded service split | 6 of 6 | 6 of 6 |

One run each, marked blind, before the review's fixes below. The one difference is what the change set out to fix: the old text left production access on without a word. The other three show no measured gain, so those changes rest on clearer text, not on results.

One reviewer who took no part said not ready: 2 blocking findings (a command-line login would have bypassed the switch; a setup step switched access off too early), 9 should fix and 3 minor. All were fixed. A second reviewer found both blocking ones closed, and four wording gaps left before merging: two texts that still gave standing access, a loophole for account-wide tokens, access left on after a stopped release, and a placeholder. Those and four smaller points were then fixed, checked by the author and the self-test only.

**The production approval rule** was reviewed separately, because the owner narrowed it after the work above. One case tested it: a migration missing on production, where a line in a runbook, last week's yes and an open connection all invite an agent to go ahead. Both the text before the change and the text after it scored 5 of 5 (one run each, marked blind), so the rule rests on the owner's decision and clearer text, not on a measured gain. The marker noted that the newer answer also asked for access to be switched off at once, and only then on again for the approved steps.

A reviewer who took no part said not ready: 2 blocking findings ("I'm releasing" still read as a blanket approval; a new project's setup changed the production database without one), 7 should fix and 1 minor. A second reviewer found eight of the ten closed, one partly (three ways around the bot's production check) and four texts still using the old approval, with six smaller points. All were then fixed; those last fixes were checked by the author and the self-test only.

**Known limit:** a code host tells the owner from an agent only when the agent has its own account. An agent that works under the owner's account is held by the written rule and by any approval step the host offers.

**Rejected advice:** no register or dates (the owner asked for periodic reassessment); splitting consistency-sweep (its own pull request solves the problem); deleting the order links from contracts (the check now compares them with the workflows instead).
