---
name: decompose-requirements
description: Turn a goal, a request, a charter item or an ADR's rules into requirements with numbered, checkable acceptance criteria and their proof, then into small tasks that each fit one pull request. Use when work is described as an outcome rather than a task, or an ADR is drafted, before planning or building it.
---

# Decompose requirements

Turns "what we want" into work that can start: requirements a reviewer can check, and tasks small enough to finish and prove in one pull request. The standard behind it is the project-playbook skill's `core/process/requirements-and-traceability.md`.

## Steps

1. **Start from why.** Name the user, the need, and the charter goal it moves. If there's no charter goal, ask the owner which goal this serves, or whether it needs one.
2. **Split by what a user can do**, one requirement per outcome a user would notice: `REQ-NNN: <what a user can do>`. A requirement that needs "and" is usually two.
3. **Write acceptance criteria** as checkable statements, numbered `AC-1`, `AC-2`…, each with its proof: a named test, a check by hand, or a review. Cover the unhappy paths: empty, too much, not allowed, offline, slow.
4. **Add security acceptance criteria** when the requirement touches access, data, input, secrets, outside services or a workflow (`core/security/security-testing.md`), or write "None" with the reason.
5. **Check the Definition of Ready** for each: proof named for every criterion, one owner, dependencies named and none blocked, a design note or ADR if it touches an interface, data or security. A requirement that isn't Ready is returned with what's missing.
6. **Cut into tasks** of about six files and two criteria each, every task one pull request, ordered so each leaves `main` releasable. The first task of a new area is the thinnest slice that reaches production.
7. **Name what's out of scope**, so it isn't built by accident.

## From an ADR

When the input is an ADR (Proposed, from the **adr-review** skill, or already Accepted), the rules of its Decision are the source, so nothing is built that no rule asked for:

1. **List the numbered rules** in the ADR's Decision. Each rule's *Enforced by* usually names the proof of its criterion.
2. **Map each rule** to a requirement and the acceptance criteria that would show it's true, reusing an existing requirement where one fits. A rule that needs no new work (an existing guard already enforces it) gets `No requirement: <reason>`.
3. **Write the requirements** as above. Each one's Trace names the ADR and its rule numbers, and its "Charter goal" is the ADR's.
4. **Fill the ADR's Requirements table**: Rule | Requirement | Acceptance criteria | Notes. Every rule appears once.
5. **Run the check.** The docs guard fails on a rule with no row, a requirement that doesn't exist or doesn't name the ADR back, or a listed criterion the requirement doesn't have.

Writing the criteria may show that a rule is vague or can't be checked. Report that as a question for the ADR, not a criterion you invent.

## Output

One file per requirement, `docs/requirements/REQ-NNN-<slug>.md`, from the requirement template, and one issue per task in the tracker linking its requirement. For an ADR, also its filled Requirements table. Report the requirements, the tasks in order, the open questions, and anything not Ready, under **Needs you**.

## Guardrails

Requirements and tasks only; no code. The owner accepts each requirement before it's built. Criteria never describe the implementation ("uses a cache") unless the owner asked for it; they describe what a user or the owner can observe.
