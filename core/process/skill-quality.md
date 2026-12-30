# Skill quality: every skill earns its place

A skill is a procedure agents follow at a moment that matters. This standard says what a good one is, how each is reviewed, and how a wrong or stale one is noticed. The **skill-review** skill is the procedure.

## The criteria

Each is scored 0 to 3 with a file and line: 0 absent, 1 claimed but not checkable, 2 present with a gap, 3 present and checkable. Scores guide an assessor; they aren't targets, and they aren't tracked over time.

| Criterion | 3 means |
|---|---|
| **Purposeful** | One job, a clear trigger, a stated result, and a measure that would show it failing |
| **Effective** | An agent following only the text gets a correct, verifiable result, and every claim it makes about scripts, files and other skills is true |
| **Efficient** | No step, file or session that doesn't change the result; effort scales with risk |
| **Secure and trusted** | Least privilege, untrusted input treated as data, go-aheads at the right tier, a record someone else can follow |
| **Scalable** | Works for a one-file repository and a large one, and says what to do where a part doesn't apply |
| **Platform-agnostic** | Assumes no tool, model, vendor or host feature, and has a fallback where a capability may be missing |
| **Composable** | No other skill claims the same job, handoffs name what's passed, and contract and text agree |

## What every skill has

| Item | Where | *Enforced by* |
|---|---|---|
| A name and a quoted description that any strict parser reads, saying what, when, and what it's not for if a neighbour is close | `SKILL.md` front matter | `guard:front-matter` |
| A contract that agrees with the text | `skill.json` | `guard:contracts` |
| A reason to exist, a measure of success, the last review and the next | its row in `skills/register.json` | `guard:skill-register` |
| Trigger cases, at least one | `evals/triggers.json` | `guard:skill-register` |
| Outcome cases, where a wrong result is costly or a defect was reported | `evals/<skill>/` | review: the **skill-review** skill |

## When a skill is reviewed

- **A small fix** (one defect, one skill, no gate, tier or trigger changed) needs one case that shows the defect, one reviewer who didn't write it, and a changelog entry as the record. The row notes the fix and keeps its review dates. Everything else follows the whole procedure.
- **On an event**: its text or contract changes; it gives a wrong result, or fails to trigger; a standard or platform it relies on changes; a defect escapes a gate it owns. A lesson needs two projects before it becomes a rule (`process/continuous-improvement.md`), but **a defect in a skill needs only one report**.
- **On a date**: at most 12 months after the last review, 6 for a skill whose tier is T2 or T3, and before every major release.

The register holds a fingerprint of the text and contract as last reviewed. When they no longer match, the check fails until the row records either a review (with its report) or a wording-only edit (with its reason). A passed date warns in the check; the release pull request must clear it.

## The lifecycle

**Proposed → Active → Retired.** A new skill needs its own trigger and result, a case no existing skill passes, and the owner's yes. A skill is proposed for merging or retiring when its cases come out the same without it, or when a neighbour does its job. A retired skill leaves its folder, its cases that still matter move to its successor, its register row goes, and the decision log keeps the date, the reason and the successor.

## Who decides

An agent may review, benchmark and draft (T1). The owner merges, which accepts the change and its register row. Retiring a skill, raising its tier or changing a gate is an explicit decision (T3), in the decision log. History is the pull requests, the changelog and the dated reports; the register holds only the latest state.
