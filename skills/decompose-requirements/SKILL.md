---
name: decompose-requirements
description: "Turn a goal, a request, a charter item or an ADR's rules into requirements with numbered, checkable acceptance criteria and their proof, ready to plan and build. Use when work is described as an outcome rather than a task, or an ADR is drafted, before planning or building it."
---

# Decompose requirements

Turns "what we want" into work that can start: requirements a reviewer can check, and a clear first slice. The standard behind it is the project-playbook skill's `core/process/requirements-and-traceability.md`.

## Steps

1. **Start from why.** Name the user, the need, and the charter goal it moves. If there's no charter goal, ask the owner which goal this serves, or whether it needs one.
2. **Split by what a user can do**, one requirement per outcome a user would notice: `REQ-NNN: <what a user can do>`. A requirement that needs "and" is usually two.
3. **Write acceptance criteria** as checkable statements, numbered `AC-1`, `AC-2`…, each with its proof: a named test, a check by hand, or a review. Cover the unhappy paths: empty, too much, not allowed, offline, slow. Where the requirement would fail its users if a speed, uptime, cost or similar number were missed, add a **quality scenario** as a row `QAS-01`…: the trigger, the response and the number, with where the number comes from (`core/process/quality-attributes.md`). Never make a number up: with no source, or no ranking in the charter, ask the owner under **Needs you**.
4. **Add security acceptance criteria** when the requirement touches access, data, input, secrets, outside services or a workflow (`core/security/security-testing.md`), or write "None" with the reason.
5. **Check the Definition of Ready** for each: proof named for every criterion, one owner, dependencies named and none blocked, a design note, or an ADR if it's hard to undo. Where an ADR is needed and missing, mark the requirement "ADR needed" and stop there: the **adr-review** skill writes and reviews it. A requirement that isn't Ready is returned with what's missing.
6. **Say how big it is.** If it fits one small pull request (about six files and two criteria), that's the task. If not, name the thinnest slice that reaches production, and leave cutting and ordering the tasks to the **plan-implementation** skill, which reads the code first.
7. **Name what's out of scope**, so it isn't built by accident.

## From an ADR

When the input is an ADR (Proposed, from the **adr-review** skill, or already Accepted), the rules of its Decision are the source, so nothing is built that no rule asked for:

1. **List the numbered rules** in the ADR's Decision. Each rule's *Enforced by* usually names the proof of its criterion.
2. **Map each rule** to a requirement and the acceptance criteria that would show it's true, reusing an existing requirement where one fits. A rule that needs no new work (an existing guard already enforces it) gets `No requirement: <reason>`.
3. **Write the requirements** as above. Each one's Trace names the ADR and its rule numbers, and its "Charter goal" is the ADR's.
4. **Fill the ADR's Requirements table**: Rule | Requirement | Acceptance criteria | Notes. Every rule appears once.
5. **Run the check.** Count the rules against the rows yourself while the ADR is Proposed; from Accepted on, the docs guard fails on a rule with no row, a requirement that doesn't exist or doesn't name the ADR back, or a listed criterion the requirement doesn't have.

Writing the criteria may show that a rule is vague or can't be checked. Report that as a question for the ADR, not a criterion you invent.

## Output

One file per requirement, `docs/requirements/REQ-NNN-<slug>.md`, from the requirement template, and one issue per requirement in the tracker once the owner accepts it. This package carries the template. In a project with only the portable protections, requirements go in `.playbook/requirements.md`, one row per criterion (Requirement | Criterion | Test | Evidence): put the REQ and AC numbers in the first two columns and keep a criterion's security questions in its text. For an ADR, also its filled Requirements table. Report the requirements, the first slice of each, the open questions, and anything not Ready, under **Needs you**.

## Guardrails

Requirements only; no code. The owner accepts each requirement before it's built. Criteria never describe the implementation ("uses a cache") unless the owner asked for it; they describe what a user or the owner can observe.
