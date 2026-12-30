---
name: adr-review
description: "Write an architecture decision record (ADR), then run it through independent reviewers in separate sessions, resolve every finding with a resolver on the strongest model, revise and re-review until the reviewers sign off (at most three rounds), draft the requirements its rules create, and hand the owner one reviewed ADR to approve. Use when a choice is hard to undo and needs an ADR, or when one is drafted and the owner hasn't accepted it yet."
---

# ADR review

Turns a decision that needs making into an ADR the owner can approve in a single read. Reviewers who didn't write it challenge it in separate sessions. A resolver settles every finding and revises the draft, and the reviewers check the revision. The loop ends with the Reviews, Requirements and Decisions tables filled in. The standard is the project-playbook skill's `core/process/decisions-and-reviews.md` ("The review loop", "From decision to requirements").

You are the **coordinator**. You run sessions and move files between them; you don't review or resolve yourself.

## Steps (keep a task list)

0. **No draft yet? Write one first**, in a session that won't review it. Take the next number, and use the project's ADR template and the standard's "What an ADR holds". Read the code the decision touches. State the problem with evidence, at least two real options and one that does nothing, numbered rules each saying how it's enforced, and every open question as a row in Decisions for the owner. Leave the status Proposed.
1. **Check the draft is reviewable**: status Proposed, every section filled or marked not applicable, and numbered rules in the Decision, each saying how it's enforced. If it isn't, return it to the author with what's missing.
2. **Triage the impact** against the standard's list and write the verdict, with the reason, in `docs/research/<date>-adr-NNNN-review/README.md`:
   - **high-impact**: every reviewer and the resolver run on the strongest model;
   - **standard**: reviewers run on a lighter model and the resolver on the strongest.

   Lighter never means the cheapest: a review is judgement. If you're unsure, it's high-impact. Model names come from the AI adapter or from the project's `AGENTS.md`.
3. **Pick the roles by the area touched**, whatever the impact: developer and security always; SRE, database, architecture, financial and UI/UX only when the ADR touches their area. Impact chooses the model, not the headcount.
4. **Round 1, blind.** Start one session per role. Each gets only:
   - the ADR file;
   - the repository at the ADR's branch;
   - the **independent-review** skill's design-review instructions for its role.

   No author chat, and no other reviewer's report. Save each report as `round1-<role>.md`, with finding IDs (`SEC-01`).
5. **Resolve.** Start a resolver session on the strongest model, separate from the author and the reviewers. It gets the ADR and every report from the round. For each finding it records one outcome in `round<N>-resolution.md`:
   - **Accepted**: the ADR is revised; name the section changed;
   - **Rejected**: give the evidence (file:line, a measurement, a rule);
   - **Owner decision**: a new row in Decisions for the owner, with the options, both sides and a recommendation.

   It saves the revised ADR, and keeps the previous draft as `draft-v<N>.md`. It may not drop a rule's *Enforced by* or weaken a security rule without an Owner decision.
6. **Re-review.** Every reviewer with an open finding gets a fresh session, on the same model tier as before, with the revised ADR and the resolution table. It closes each of its findings, keeps it open with the reason, or adds new ones, as `round<N+1>-<role>.md`. A blocking finding closes only when its reviewer agrees, or when the owner decides it.
7. **Repeat 5–6** until every reviewer says go, or go with each condition resolved, or **three rounds** have run. Anything still disputed after round 3 becomes an Owner decision that states both positions. Don't run a fourth round. If round 3's resolution changed the text for a blocking finding, that finding's reviewer confirms the changed lines only, and raises nothing new.
8. **Draft the requirements** with the **decompose-requirements** skill, from the final draft. Each numbered rule maps to a requirement and its acceptance criteria, or to `No requirement: <reason>`. Fill the ADR's Requirements table. Requirement files stay Open, and the owner approves them with the ADR. If a rule proves too vague to write a criterion for, reword it and have the reviewer it concerns confirm that rule. Count the Decision's rules against the table's rows yourself: the docs guard checks that only once the ADR is Accepted.
9. **Finish the ADR**:
   - the Reviews table: role, final verdict, every condition ID and its resolution;
   - the status line: "Proposed. Reviewed in N rounds; ready for the owner";
   - the review folder's README: the rounds, the model each session ran on, and each round's outcome.

   Then run the project's check.
10. **Open one draft pull request** with the ADR, the review folder and the requirement files. Mark it ready, and report.

## Output

The reviewed ADR, `docs/research/<date>-adr-NNNN-review/` (README, every round's reports and resolutions, earlier drafts), the drafted `docs/requirements/REQ-NNN-*.md` files, and a report. Under **Needs you**, the report lists:
- each Owner decision with its recommendation;
- the requirements to approve;
- anything the reviewers rejected outright (a no-go).

## Guardrails

- Never mark the ADR Accepted: only the owner does.
- Never give a reviewer the author's reasoning, or another reviewer's report, before it has written its own.
- Never let the resolver review its own revision.
- Never close a blocking finding without its reviewer's agreement or the owner's decision.
- A no-go that survives round 3 is reported as a no-go. It isn't averaged away.
- If separate sessions aren't available, say the review isn't independent, and run each role and the resolver one after another, each starting only from its files.
