---
name: close-out
description: "Close out a decision after its pull request merges: check the definition of done, write the check-by-hand list, update the delivery record and the ADR, and report what is and isn't proven. Use after an ADR's build step merges, or when asked what's left to finish on a decision. Not for the state of the whole project (status-report)."
---

# Close-out

Merging is not the end of a decision. A change that passed its tests is **Implemented**; it's **Verified** only when it has met the real thing it depends on: a model, the code host, a payment provider, a cloud account. Tests use stand-ins for those, and stand-ins can agree with code that is wrong. This skill closes that gap and leaves a record anyone can read: which pull requests built a decision, which tests cover it, what was checked by hand, and what is still unproven.

It runs after a decision's pull request merges (each build step, and the last one), and whenever the owner asks what's left. It never marks anything Verified on its own, never applies anything to a live system, and never changes an ADR's decision.

## Ground rules

- Follow the repo's `AGENTS.md`: a branch, the full local check (the project's one check command) before pushing, one draft pull request.
- **Every claim comes from something you read in this session**: the merged pull requests, the test files, the ADR, the CI result. Not from memory.
- **The owner decides** statuses past Implemented, and anything listed under "Needs you".
- An ADR is historical. Add its dated implementation note and update its status line; never rewrite its decision.

## Steps (keep a task list)

### 1. Gather

Read the ADR, its plan, its reviews and its decisions table. List the pull requests that built it (search the code host for merged ones naming the ADR, plus any the ADR or the owner names), the tests they added, and the CI result on `main` after the last merge.

### 2. Definition of done

Each pull request already met the Definition of Done in the project-playbook skill's `core/process/sdlc.md`. This list is for the decision. Report each item as done, missing, or not applicable:

- [ ] Every question in the ADR's "Decisions for the owner" has an answer, recorded with the date
- [ ] Each step was its own pull request from the newest `main`, none stacked on another
- [ ] Every pull request that changed behaviour, security, data or a workflow had an independent review (the **code-review** skill), its findings fixed with tests or left with a reason
- [ ] The full check and every CI job that applies passed on `main` after the merge
- [ ] Every review condition in the ADR has a resolution
- [ ] Before the status becomes Implemented, every requirement in the ADR's Requirements table is Done, Cancelled, or Partial with only the check by hand outstanding, written `Partial (only the check by hand is left)` (the **validate-acceptance** skill). Before Verified, every one is Done or Cancelled. The docs guard checks both
- [ ] Docs, diagrams, the docs index, the changelog line and the risk register were updated where they apply
- [ ] Manual steps on staging were done and recorded (the **apply-migration** skill)
- [ ] The ADR has a dated implementation note for this step, ending with its code review and known limits
- [ ] A check by hand exists if the decision depends on an outside system (step 3)
- [ ] The ADR's tracker issue has this step ticked with a dated note and its evidence (commit, PR, test count), and any owner decision is in the decision log

Fix what's safe in this pull request (a missing implementation note, a stale index row). Put the rest under "Needs you".

### 3. The check by hand

Ask: does this decision depend on something the tests replace with a stand-in, and that the smoke test and the hourly health check can't reach? If yes, add a checklist to `docs/adr/verify-by-hand.md` using the shape in `docs/templates/verify-checklist.md` (copy that template to `docs/adr/verify-by-hand.md` first if the file doesn't exist, and list it in `docs/README.md`):

- **Before you start**: what the owner needs, with notes. Throwaway resources and credentials scoped to them alone.
- **Steps**: a numbered table of Do and Expect, about half an hour in all. Every Expect is concrete: the line that prints, the page that shows, what must be gone afterwards. Cleaning up is a step.
- **The same steps as commands**, to paste.
- **Record**: versions, operating system, the service or model used, and for each step "passed" or what happened.

Link the checklist from the ADR's last plan phase and from its row in the delivery record. If nothing outside needs checking, say so in the record ("Not needed: …") rather than leaving the cell empty.

When the owner reports that every step passed, run the **validate-acceptance** skill again so the requirements that waited on it become Done, tick the plan phase, set the ADR's status to **Verified (checked by hand YYYY-MM-DD)**, and date the record. When a step failed, that step is the finding: write it up and offer a fix as its own pull request.

### 4. The delivery record

In `docs/adr/delivery-record.md` (from `docs/templates/delivery-record.md` if the project doesn't have one yet; list it in `docs/README.md`):

1. **The ADR's row**: linked number and decision, date accepted, the pull requests that built it, its tests, the check by hand (date and what was seen, or "not yet" with the checklist link), status.
2. **Known limits carried forward**: one row per ADR. Rewrite a row when a later pull request removes the limit.
3. **Follow-ups delivered**: dated, newest first, with the ADR and phase each closes and its tests. For a batch, one line with the totals (findings fixed, tests passed and skipped).
4. **Open questions** found while building, one line each.

Then make the ADR's status line and its row in `docs/README.md` say the same thing as the record. Statuses move one way: Accepted → Implemented → Verified → Complete.

### 5. Sweep if it moved a part

If the decision added or moved a part (a workflow, a service, a table, a scheduled job, a deploy path), run the **consistency-sweep** skill next, as its own pull request.

### 6. Open the pull request and report

After the last step, or when a check by hand comes back: one draft pull request, `docs/close-out-adr-NNNN`, with the record, the ADR note and any checklist. Mark it ready when the check passes. For an earlier step, put the note and the record in the next step's pull request instead of opening one for them.

Answer the eight lessons questions (`core/process/continuous-improvement.md`) and add a row for each lesson worth keeping.

Report in this shape, and don't recap the steps:

```markdown
ADR-NNNN is <Implemented | Verified | Complete>. <close-out PR link, green or not>
Proven: <what was checked against the real thing, or "nothing yet">.
Not yet: <what isn't, with the checklist link>.
Next: <the one next step>.

## What's left
<Needs you, Waiting on you, Left on the build, Parking lot: drawn from the tracker>
```

## Why this exists

On a past project, seven decisions were built, reviewed and fully tested with stand-ins, yet none had met the real model, the real code host or the real CI it depended on. Writing a checklist per decision, and keeping "Implemented" apart from "Verified" in a record, made the unproven ones visible, and each checklist took about half an hour to run.
