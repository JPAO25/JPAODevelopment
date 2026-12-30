# Round 1: the 19 skills as a system

**Scope:** all `skills/*/SKILL.md` and `skill.json`, `workflows/`, the standards they cite, `scripts/validate.py`, `scripts/selftest.sh`. Read at `66bb2ea`.
**Method:** read the files; parse each front matter with PyYAML 6.0.3 `safe_load`; compare every composition link and workflow edge with a script; read the published specification and guidance on 2026-12-30.
**Limits:** the 20 trigger requests were judged by one reader, not run on an agent platform, so they show ambiguity and not a measured trigger rate. The published `skills-ref` validator was not run: this session's permission system refused the command that would have installed it. No other assessor's report was read. The clone holds one commit, so statements about history are limited to that.

## Verdict

The division of labour is sound and the contracts are well formed. What is missing is evidence: nothing in the repository shows that any skill triggers correctly or improves a result. Two problems need fixing first: 14 of 19 front matters aren't valid YAML, and one workflow has the owner accept an ADR before it is reviewed. No skill should be deleted on system grounds. Merging **adr-review** into **independent-review** would break the 200-line budget (130 + 147 lines), and their jobs differ: one coordinates, one reviews.

## Findings

| ID | Severity | Where | What goes wrong | Smallest fix |
|---|---|---|---|---|
| SYS-01 | Blocking | line 3 of 14 `SKILL.md` files (list in §2) | An unquoted description contains a colon and a space, which YAML reads as a new mapping: "mapping values are not allowed here". The published client guide says to skip a skill whose YAML can't be parsed and only suggests a repair step, so on a strict client **release**, **apply-migration**, **production-incident** and 11 others don't exist. A public report shows an installer refusing skills for this exact cause. A tolerant platform hides the fault | Quote all 19 descriptions. Parse the front matter in the check, not `grep` (`scripts/selftest.sh:30`) |
| SYS-02 | Blocking | `workflows/architecture-modernization.json:76-80` | The gate "owner: accepts the ADR" is before step 4, and step 4 is **adr-review**. Followed as written, the owner accepts a decision no one has reviewed. **adr-review** itself runs "before the owner accepts it" | Move the gate to before step 5 |
| SYS-03 | Should fix | `workflows/architecture-modernization.json` steps 5-9 | There is no diff-only review and no **validate-acceptance**, though rule 9 (`skills/project-playbook/SKILL.md:66`) requires the first and close-out's checklist (`skills/close-out/SKILL.md:31,34`) requires both. The riskiest workflow has the fewest checks | Add **independent-review** after the build and **validate-acceptance** before **close-out** |
| SYS-04 | Should fix | `workflows/feature-development.json` step 3 | **test-generation** depends only on the plan (step 1), so tests may be written while **adr-review** (step 2) is still changing the ADR and its criteria | Make step 3 depend on step 2; say step 2 is skipped when there is no ADR |
| SYS-05 | Should fix | `core/process/sdlc.md:36`; `workflows/feature-development.json:18` | "Agent drafts" the ADR, but no skill drafts one and no step names it. **adr-review** starts from a draft (`SKILL.md:14`). "Write an ADR for moving to a queue" picks the reviewer, which sends it back to an author that doesn't exist | Add a short "Draft the ADR" step to **plan-implementation**, pointing to the standard and template. Not a twentieth skill |
| SYS-06 | Should fix | `workflows/lessons-learned-integration.json`; `core/process/continuous-improvement.md:7` | The eight lessons questions are to be asked at every close-out, postmortem and release. None of the three skills mentions them, `docs/lessons.md` or a hit count, and no skill in the workflow does either. The workflow's steps run and no lesson is recorded | One line in **close-out**, **production-incident** and **release**: answer the questions and write the rows |
| SYS-07 | Should fix | the whole of `skills/`; `docs/agent-trial.md` Results | No evaluation, trigger test, usage count or outcome exists for any skill. The one planned trial has never run on either platform. `docs/definition-of-success.md` item 3 says "Contracts hold", which shows the files are well formed and not that they work | §5 |
| SYS-08 | Should fix | installed copies; `AGENTS.md:52` | Re-adding skills after a release is a hand step nothing checks, so an installed family can stay versions behind or incomplete without anyone noticing | Have **status-report** compare the loaded router's version with the project's `.playbook.json` and report a mismatch |
| SYS-09 | Should fix | `adapters/ai/generic/README.md:9` | An agent with no skill system is told to pick the skill whose `triggers` match in `index.json`. `index.json` has no triggers, only purposes, so it must guess or open 19 contracts. The Codex adapter follows the same path | Add triggers to each index row (98 of 150 lines used), or tell it to use the description |
| SYS-10 | Should fix | descriptions of **new-project** and **assess-codebase** | "Put my existing repo on the playbook" matches both. **new-project** says "Initialize a repository" and "any new project or repo", so it can win and skip the assessment | State "an empty or new repository" in one, "an existing repository, first" in the other |
| SYS-11 | Should fix | descriptions of **independent-review** and **ux-review** | Both review a design, and both name UI/UX. "Review this page design" is a tie, with different outputs and severity words | **independent-review**: "a technical design or ADR"; **ux-review**: "a page, flow or mockup" |
| SYS-12 | Should fix | descriptions of **close-out** and **status-report** | "What's left?" matches "what's left to finish" and the "What's left block" | **close-out**: "what's left to finish on a decision (an ADR)", as its contract already says |
| SYS-13 | Should fix | contracts of **validate-acceptance**, **close-out**, **adr-review** | **validate-acceptance** says it runs after **close-out**; close-out's text (`SKILL.md:34`) and feature-development need it before. **plan-implementation**, **adr-review** and **decompose-requirements** form a loop through their before and after links | Fix those links as in §3 |
| SYS-14 | Should fix | `skills/consistency-sweep/SKILL.md:21,37`; `skills/close-out/SKILL.md:23`; `skills/release/SKILL.md:44,55`; `skills/production-incident/SKILL.md:12` | One code host's and one hosting platform's features stand in "tool-free" text without the brand name, so the check passes. On another host the commands and fields don't exist | Move them to the adapters; add the terms in §4 to the check |
| SYS-15 | Should fix | contracts of **apply-migration**, **release** | The text sends the reader to `adapters/stack/<stack>/`, but each contract packages one stack only. The installed skill on either other stack points to a file that isn't in it | List each stack's file where it exists; where none exists, say what to do instead |
| SYS-16 | Minor | `skills/plan-implementation/SKILL.md:13` | Sends an ADR to **independent-review**; the router (line 92) and standard send it to **adr-review** | Name **adr-review** |
| SYS-17 | Minor | `adapters/ai/generic/README.md:23` | "A second platform proves this adapter in v2.4". The version is 3.0.0 and the trial hasn't run | Say it is unproven |
| SYS-18 | Minor | `workflows/project-health-assessment.json` | An assessment runs **consistency-sweep** and **performance-review**, which both change the project | Say "report only" in the step's decision |

## 1. Overlap

| Job | Claimed by | Should own it |
|---|---|---|
| Which role looks for what in a design | **independent-review** lines 14-20; `core/process/decisions-and-reviews.md:60-66`: nearly the same table, already worded differently on redirects | The skill; the standard keeps the rule and a pointer |
| Report format for a design review | **independent-review** 33-48; the standard 68-73; `docs/templates/review-template.md` | The template |
| Review rounds, finding IDs, folder layout | **adr-review** 22-34; **independent-review** 50-55; the standard 77-79. They disagree: **independent-review** has no round limit and no resolver | **adr-review**; delete lines 50-55 of the other and point to it |
| ADR rules mapped to requirements | **decompose-requirements** "From an ADR"; **adr-review** step 8; the standard 50-54 | **decompose-requirements** |
| ADR drafting | nobody | **plan-implementation** (SYS-05) |
| Live-site check | **production-incident** step 0; **apply-migration** 44; **release** 26 | **production-incident** step 0; the others keep one line |
| Applying a production migration | **apply-migration**; **release** 10, 17 and 46 | **apply-migration**; **release** keeps the refusal message |
| Postmortem shape | **production-incident** step 5, and again as a skeleton at 77-91, and a project template | The template; delete the skeleton |
| Versions and the changelog | **release** 57-61; `core/process/sop-versioning-and-changelog.md` | The standard |
| Definition of done | `core/process/sdlc.md`; **close-out** step 2; **validate-acceptance** | Three objects: a pull request, a decision, a requirement. Keep all three and name the object each time |
| Finding dead code, drift and missing tests | **consistency-sweep** 5-6; **tech-debt-review** 2 | Sweep: docs and the playbook. Debt: code |
| Playbook compliance of a repository | **assess-codebase** 4; **consistency-sweep** 3; **security-assessment** 3 | Fine as is: first look, upkeep, depth |
| Security review of a change | **independent-review** 3 (a diff); **security-assessment** (a system) | Fine as is; the descriptions should say diff and system |
| Making a new playbook version | **new-project** 54-58; `core/process/playbook-versions.md:49-55`; `AGENTS.md:44-52` | `AGENTS.md`; remove it from **new-project**, whose users never need it |

The first three rows, the postmortem and the last row are the same procedure written out more than once. The severity words also differ by skill (blocking / should fix / minor; A / B / C; Blocker / Major / Minor; Critical to Info), so **status-report** can't rank findings from two skills together.

## 2. Triggering

**Front matter.** Valid: adr-review, consistency-sweep, decompose-requirements, independent-review, new-project. Invalid: apply-migration, assess-codebase, close-out, performance-review, plan-implementation, production-incident, project-playbook, release, security-assessment, status-report, tech-debt-review, test-generation, ux-review, validate-acceptance.

**Limits.** All names match their folder and the character rules. Descriptions run from 259 to 475 characters (limit 1,024), all say what and when, and every body is under 113 lines (guidance: 500). The family's own `skill.json` is an extra file, which the specification allows. Guidance also recommends naming near-misses; only **production-incident** says anything about a competing skill.

| # | Owner's request | Picks | Right? |
|---|---|---|---|
| 1 | Review PR 42 before I merge | independent-review | Yes |
| 2 | Write an ADR for moving to a queue | adr-review | **No**: it needs a draft (SYS-05) |
| 3 | Is the export feature finished? | validate-acceptance | Yes |
| 4 | What's left? | close-out or status-report | **Tie**; should be status-report (SYS-12) |
| 5 | The dashboard takes 9 seconds to load | performance-review | Yes |
| 6 | The site is showing wrong prices | production-incident | Yes |
| 7 | The export drops the last row, fix it | test-generation | Partly: starts well, but no description leads to the bug-resolution workflow |
| 8 | Clean up this messy module | consistency-sweep ("cleanup") | **No**: it only lists code candidates; should be tech-debt-review |
| 9 | Upgrade us to the new playbook | consistency-sweep | Yes |
| 10 | I'm releasing | release and apply-migration | Both fire, and that is right; the order is only in the text |
| 11 | Roll back yesterday's release | release | Yes |
| 12 | Review this landing page design | independent-review or ux-review | **Tie**; should be ux-review (SYS-11) |
| 13 | Is this sign-in change secure? | security-assessment or independent-review | **Tie**; for one change it should be independent-review |
| 14 | Plan the billing feature | plan-implementation | **No**: no requirements yet; should be decompose-requirements. The prerequisite catches it after loading |
| 15 | Put my existing repo on the playbook | new-project or assess-codebase | **Tie**; should be assess-codebase (SYS-10) |
| 16 | Last night's job didn't run | production-incident | Yes |
| 17 | Is this 63% figure right? | independent-review | Yes |
| 18 | Is the release skill any good? | release or none | **No**: nothing reviews a skill (§5) |
| 19 | Write this week's update for investors | status-report | **No**: it is an internal report naming risks; none should fire |
| 20 | Translate the README into Spanish | project-playbook | Yes in a playbook repo, by design ("any change"); otherwise none |

Ten are right, one is partly right, five are wrong and four are ties. The cheap fixes are a "not for" clause in five descriptions: consistency-sweep, plan-implementation, close-out, independent-review and new-project.

## 3. Composition

- Every skill is in at least one workflow. **production-incident** is in one, only as the entry question for bugs, although an incident is the case with the least time to improvise.
- Links are not symmetric: 13 of 28 `before` links have no matching `after`, 7 of 22 `after` links have no matching `before`, and 13 of 19 `with` links go one way.
- 49 of the 81 workflow edges join two skills whose contracts declare no order for them. Four run against the declared order: lessons-learned puts **independent-review** before **project-playbook**; feature-development puts **validate-acceptance** before **close-out**; security-remediation and ux-improvement put it after **release**. The last two mean the owner releases a fix before anyone has checked its criteria.
- The validator only checks that the names exist (`scripts/validate.py:66-69`). Nothing reads the links for any decision, so nothing notices when they are wrong.
- **Recommendation:** delete `before` and `after` from the contracts and let workflows own the order; keep `with` only where one skill calls another. If they stay, a check must fail on an asymmetric link and on a workflow edge that contradicts one. Correcting them by hand would only last until the next change.
- **project-playbook** is the "build" step in 9 workflows but is a router with no build procedure. This works because it points to `core/process/sdlc.md`; the workflow README should say so.

## 4. Portability

| Assumed | Where | Why the check misses it |
|---|---|---|
| One code host's command line, API and merge field | **close-out** 23; **consistency-sweep** 37 | `gh`, "REST API" and `mergeable_state` aren't brand names |
| One CI system's link type | **consistency-sweep** 34 (`workflow_run`, `needs`) | Same |
| Code-host rulesets, protected environments | **release** 55; **new-project** 36 | Same |
| One hosting platform's sign-in page, error codes and policy names | **production-incident** 12, 20 ("Access", "1xxx"); **release** 44 ("Service Auth") | "Access" is an ordinary word |
| Node, Python 3, a POSIX shell, `/tmp` | **consistency-sweep** 21-32; **new-project** 58; **production-incident** 14-18; **independent-review** 67 | Not vendors. A Python-only project still needs Node to upgrade |
| Two model tiers and separate sessions | **adr-review** 15-33 | Its fallback (58) covers sessions; for one model, the contract escalates but the text gives no step |
| A website with a data file and a nightly publish | **production-incident** 12, **apply-migration** 44, **release** 34-36 | Product shape, not a tool. A library or command-line project has none of these |

Git itself is a fair assumption. Smallest guard: add `gh `, `mergeable_state`, `workflow_run`, `Service Auth` and `1xxx` to a second, commented list in the check.

## 5. Governance

**Evidence today.** Contracts, links, budgets and versions are checked on every pull request. Workflows and skills have no recorded run in this repository apart from the ADR review folders, which do show **adr-review**'s and **independent-review**'s procedures finding real defects (REQ-002 still carries two blocking ones). That is the only outcome evidence for any skill.

**How a wrong skill is noticed today.** The owner notices, and may file the "Problem with a skill" issue. Nothing else would. Every contract carries the family's version, so a skill untouched for a year reads as current.

**What the lessons path misses.**
1. Its unit is a lesson in a project. A skill that doesn't trigger, or triggers wrongly, produces no lesson row: nobody knows it should have run.
2. Promotion needs two projects. That is right for a new rule and wrong for a defect: a wrong step in a skill should be fixed after one report.
3. A "skill step" counts as an executable guard (`continuous-improvement.md:29`), but it is a prompt. `scaling-and-measurement.md:61` says prompt-only rules are the usual culprits.
4. "No hits in a year" can't be computed for a skill, because nothing counts its use.

**Published guidance.** The specification's site suggests 2 or 3 realistic cases per skill in `evals/evals.json`, each run with the skill and without it (or with the old version), graded on checkable assertions, and about 20 trigger queries per skill, half of them near-misses, each run about three times. Anthropic's guide asks for at least three evaluations, written before the documentation.

**Smallest useful size.**
1. The front matter is parsed strictly in the check (SYS-01).
2. One `evals/triggers.json` for the family: the 20 requests above with the expected skill or "none". One file, because the errors are between skills.
3. Two or three output cases for the five skills where a wrong result costs most: **release**, **apply-migration**, **production-incident**, **independent-review**, **validate-acceptance**. Others get a case when a defect is reported, and that case is the defect.
4. One **skill-review** skill of about 60 lines: take one skill or a changed set, run its cases with and without the change in fresh sessions, have a separate reviewer apply fixed criteria, and return keep, improve, merge, split or retire with evidence. A defect needs one report, not two projects.
5. It runs when a skill's text or description changes, when a defect is reported, and before a major release. The owner approves its changes, and the pull request and changelog are the history.

**What would be bureaucracy:** a review calendar for all 19, scores tracked over time, a register or an owner per skill, a separate version per skill, evaluations in every pull request's check (they cost model runs and vary), and a standing panel. Also a dashboard before there are three runs to show.

**Where this meets planned work.**
- ADR-0001 option D (line 150) rejected "new skills for each gap" for now. A new skill needs the owner to say this case differs; the owner's request may be that answer, but record it.
- ADR-0002 to 0004 are reserved, so this decision takes 0008. If it's built, rule 15's limits apply: no context budget is raised. The router has 191 of 200 lines, so it can take one row and little else.
- REQ-002 P-2 plans "an eval set in the check" for a product's AI features. Use the same case format for skills, and settle there that model runs don't sit in the required check.
- REQ-002 P-3 changes how deep a review goes by risk tier, and so changes **independent-review**. Don't rewrite that skill twice.
- REQ-002 P-8 (build and attest `.skill` files) and the carried findings DEV-05 and ARCH-05 (how AI adapters ship files) decide how an installed copy proves its version, which SYS-08 needs.

## What's good and should stay

Workflows name skills and never repeat their steps. Contracts separate what a skill may do from how. Budgets are enforced, and descriptions are short and state when to act. The refusal to let work grade itself is real in the text, and its review folders are the best evidence here.

**Sources:** [specification](https://agentskills.io/specification), [evaluating skills](https://agentskills.io/skill-creation/evaluating-skills), [optimizing descriptions](https://agentskills.io/skill-creation/optimizing-descriptions), [client guide](https://agentskills.io/client-implementation/adding-skills-support), [Anthropic's authoring guide](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices), [public report of the YAML failure](https://discussions.unity.com/t/four-skills-in-unity-technologies-skills-have-invalid-yaml-frontmatter-and-cant-be-installed/1736439).
