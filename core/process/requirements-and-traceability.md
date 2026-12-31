# Requirements, traceability and planning

Every change traces to a reason: a charter goal, a requirement with checkable criteria, or a decision. Status comes from evidence, never from a hand-set field. This page is how a project answers "why does this code exist?" and "is it done?".

A small project with one owner can start with the charter and a requirement per feature. The RAID log, decision rights table and RACI come in once there's a second person or an agent team.

## Start with why

| Practice | Why | Minimum |
|---|---|---|
| **A one-page charter before the first requirement**: the problem, who the users are, success in numbers, the qualities that matter most in order, what's out of scope, and the constraints (budget, deadline, compliance) | Without a shared "why", scope drifts and every trade-off is argued from scratch | `docs/charter.md` from `docs/templates/charter.md` |
| **Every requirement and ADR names the charter goal it serves** | A requirement with no goal is the first thing to cut | The requirement template's "Charter goal" line |
| **A cut line per release.** Move the date, not the bar. Each item says its benefit to users in one line | Scope creep is the main cause of slips. On a past project one release grew from 9 to 19 requirements in four days | A frozen list per release in `CHANGELOG.md` `## Unreleased` or a milestone |
| **Retire work the day a feature is cancelled**: its requirements, open tasks, branches and docs | Dead work keeps costing. On a past project about a fifth of all model spend went to features later cancelled | A "Cancelled" status that closes what links to it |

## Requirements

One file per requirement, `docs/requirements/REQ-NNN-<slug>.md`, from `docs/templates/requirement.md`. The number comes from one source (the next free number in the folder, checked on `main`, or the issue number); never invent one on a branch.

- **Acceptance criteria are numbered, checkable statements** (`AC-1: a search for "Mar 12" shows only events on that date`). "Works well" isn't a criterion.
- **Each criterion names its proof**: the test, the check by hand, or the review that shows it's met.
- **Status is computed, not set.** A requirement is *Done* when every criterion has passing evidence on `main`; *Partial* when some do (written `Partial (only the check by hand is left)` when that's all that's missing); *Open* otherwise. Hand-set statuses drift into "partial" forever.
- **Trace forward and back.** The requirement lists the ADR, PRs and tests that carry it. An ADR maps each of its rules to the criteria that carry it (`process/decisions-and-reviews.md`, "From decision to requirements"). A PR links the requirement (its title or body names `REQ-NNN`).
- **Non-functional requirements are requirements**: performance budgets, accessibility, privacy and security get criteria and proof like anything else, with a number (`process/quality-attributes.md`).

## The Definition of Ready (the mirror of Done)

Work starts only when it has:

- [ ] acceptance criteria and the proof for each;
- [ ] one owner;
- [ ] a size within the task caps (`process/scaling-and-measurement.md`), or a split;
- [ ] its dependencies named, and none of them blocked;
- [ ] a design note or ADR if it touches an interface, data or security;
- [ ] security acceptance criteria if it touches access, data, input, secrets, outside services or a workflow (`security/security-testing.md`), or "None" with the reason;
- [ ] the charter goal it serves.

Most rework comes from starting work that wasn't understood. On a past project, five of eleven rework corrections traced back to the wording of the request itself; tasks that said who does what, and who must not, cut corrections from 3.4 to 0.5 per ten runs.

## Decision rights

Write down who decides what, with thresholds, in `AGENTS.md` `## This project` (or `docs/ways-of-working.md` for a team). The defaults:

| Goes to the owner | Below the threshold, the team decides |
|---|---|
| Scope changes, new paid services, plan changes | Order of work inside an accepted release |
| A slip of more than 5 working days | Smaller slips, reported in the status note |
| Accepting a security risk, at any severity | Fixing a finding inside its deadline |
| An ADR's decision or status | Drafting the ADR and its options |
| Words users read about privacy or money | Other interface wording, kept consistent |

## Escalations

One format, so the owner decides in one read. It goes under **Needs you** (`communication.md`):

1. **The issue**, in one line.
2. **The impact** if nothing is decided, with a number or a date.
3. **At least two options**, each with its cost.
4. **The recommendation.**
5. **Decide by**: the date after which the default happens or the work stalls.

A re-ask says what changed since the last time. A duplicate escalation with no new information is refused; on a past project one problem was escalated 17 times with nothing new.

**A decision stays open until the work that carries it out merges.** Approved is not done: approved items that leave every list are forgotten while the work waits.

## The RAID log (teams)

`docs/raid-log.md`: Risks, Assumptions, Issues, Dependencies and Decisions, one table each, every row with an ID, an owner, a date and a next review. Security risks stay in the risk register; the RAID log links them. Reviewed weekly.

## Every open item has a next step

- Every open task, requirement and escalation has **one named next step and an owner**.
- **Blocked says what clears it**: the thing missing, who can provide it, and the command or action that unblocks it (and that command exists).
- Anything with no movement for a set time (default: 5 working days) is flagged in the status note. On a past project a task sat in progress for 12 days with nobody working on it.

## RACI and CODEOWNERS (teams)

With more than one person or an agent team, add `docs/team/raci.md` (each activity: one Accountable, the Responsible roles, who's Consulted and Informed) and a code-owners file (review by path: code needs tests and a security look; interfaces and dependencies need the architect; UI needs a design check). With one owner, `AGENTS.md` is enough. The Advanced profile scaffolds both (`process/adoption-profiles.md`).
