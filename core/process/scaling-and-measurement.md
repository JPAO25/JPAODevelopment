# Scaling, measurement, cost and lessons

A project scales when more contributors make it faster, not more tangled. That takes small batches, records that don't collide, automation for anything that needs no judgement, a few honest numbers, and lessons that turn into guards.

## Small batches

| Rule | Default | Why |
|---|---|---|
| **Split a task** that names more than about 6 files or 2 acceptance criteria | ~6 files, ~2 criteria | Oversized tasks blow review rounds and agent turn limits |
| **Group a feature's small tasks into a work package**, each still its own PR from the newest `main` | ≤5 tasks, ≤8 files, about 2 days | Related work moves together without one giant PR |
| **One PR per piece of work, never stacked** (`process/sop-pull-request.md`). Dependent work may start on a local branch from its parent, but its PR opens from the newest `main` after the parent merges. A project may allow stacking for one named area, with the retarget rule | | A stacked PR is reviewed against code that may still change |
| **Ship a tiny end-to-end feature first** ("hello world" through build, test, review, staging and Release) and keep it as the toolchain's self-test | | On a past project a 30-line greeting command pushed through the pipeline found 22 plumbing defects before any real feature |

## Records that don't collide

| Rule | Why |
|---|---|
| **One file per record**: a requirement, an ADR, a finding, a lesson. No shared append-only lists edited by parallel branches | On a past project, shared list files caused 49 merge conflicts resolved by hand |
| **IDs come from one source**: the next number on `main`, an issue number, or a counter script. Never "the next number" worked out on a branch | On a past project one ID was issued three times in a cycle and 39 rows were lost |
| **Split hot files before working in parallel.** Keep modules small enough to read in one sitting, and split a large one behind an unchanged interface | On a past project 17 of 21 tasks edited one 6,400-line file and parallel work saved 4%. After the split, it saved 58% |
| **Changelog lines**: one line under `## Unreleased` (`process/sop-versioning-and-changelog.md`); on a conflict, keep both lines. A project with many parallel writers (an agent team) may move to one fragment file per change in `changelog.d/`, folded in at Release, by ADR: the scaffold's `changelog.mjs` reads only `## Unreleased` today | Shared lists conflict under parallel work |

## Flow

| Rule | Why |
|---|---|
| **Limit work in progress, set against the real queue.** A cap below what's already open starves the team | On a past project a cap of 30 was set while 79 items were open |
| **Blocked work leaves the active lane.** A task waiting on a decision, a red `main` or another person doesn't hold a seat; it's listed with what it waits on | On a past project two stuck tasks held both builder slots and the run ended after 7 of 20 cycles |
| **Route work to whoever can do it, and stop after two failed attempts.** Never re-send work that waits on a person; hold it | On a past project one review was re-sent 28 times, and two tasks burned 45 and 27 runs on files nobody assigned could change |
| **If code can see the trigger, code acts on it**, with a person as backstop. A report line nobody must act on is not a control | Detected-but-ignored is the common failure: thousands of commits sat unreleased behind a report line |
| **If it needs no judgement, automate it**: formatting, IDs, changelog assembly, status from the tracker, the release mechanics | People and agents spend effort only where it counts |
| **Governance runs beside the work, not in front of it**: cheap deterministic checks on every change, heavier reviews by risk (`process/decisions-and-reviews.md`) | Process overhead can quietly stall delivery |

## Measure

Pick a few numbers, record a dated baseline, and judge every process change against them, with quality guardrails that must not get worse. Close on the number even when it says no. The first five are based on DORA's: compute them from the record (releases, their history, and the incidents the owner labelled), over 90 days. Each figure carries its count, or says "no data" or "couldn't read", and none is a target or a gate. *Enforced by* `guard:measures` where the stack records its releases; elsewhere `review`.

| Number | What it shows |
|---|---|
| **Lead time** (median, from a commit to the first release that has it, the bot's own commits left out) | How fast work flows |
| **Deployment frequency** (releases per week that ship a new commit) | How often value ships |
| **Change failure rate** (share of releases that were live when an incident was opened, each counted once; "at least" when one can't be placed) | How safe the path is |
| **Recovery time** (median, from an incident's opening to its final close, whatever caused it; one still open is "unresolved"), and **rework rate** (share of releases that were rollbacks, or shipped, planned or not, while an incident was open) | How well you respond, and how much of the shipping is repair |
| **Work sent back** (pull requests or tasks, per ten) | How clear the work was |
| **Cost per accepted change** (agent teams: model spend per merged, accepted task, rework included) | What each result really costs |

Write the snapshot in the status note when it's due. On a past project, measuring cost per accepted task and fixing what it showed took it from $13.14 to $2.75 in four days, while first-pass acceptance rose from 3 of 6 to 29 of 29.

## Cost guardrails

- **Every paid resource has a budget and an alert** at 50%, 80% and 100%, sent to the owner.
- **CI minutes are a budget** (`process/ci-standard.md`).
- **Assess before adopting** a framework or service: fit, cost, risk, a small spike, then an ADR (the stack adapter's tech-stack page lists what was declined).
- **Count outside help in the cost.** A long guide fed into an agent run is context too.

## Lessons

A lesson written only as prose repeats. Each one gets an **executable guard**: a test, a lint rule, a template field, a workflow check or a skill step, with a failing example that proves it.

- Record lessons one per row in `docs/lessons.md` (from `docs/templates/lessons.md`): what happened, the rule, the guard that enforces it, a review date two weeks out, and a hit count.
- **A lesson that recurs after its guard** moves to *did not hold*, and its guard is redesigned. Prompt-only rules are the usual culprits.
- Postmortems and sweeps feed this file. Lessons in the skills themselves are written as "on a past project".

## Anti-patterns

- Rules that live only in a prompt, a persona or a doc.
- Detection without action: a warning nobody has to act on.
- Re-sending work that can't succeed, or that waits on a person.
- Sign-offs tied to a branch instead of the commit they reviewed.
- IDs picked by hand on parallel branches; shared append-only files; giant hot files.
- Stand-ins taken as proof of safety; environment mismatches labelled "flaky".
- Fail-open reads: unreadable treated as empty, a future timestamp treated as fresh.
- Unpinned images, tools or actions (`latest`).
- Scope with no cut line; caps and budgets set without looking at today's numbers.
- Owner-side merges that skip the checks everyone else must pass.
