# Continuous improvement: from one project's lesson to every project's rule

The playbook gets better only from demonstrated value. A lesson from one piece of work becomes a guard in that project first, and a universal rule only after it has held on more than one project.

## After every initiative

At each close-out, postmortem and release, ask the eight questions, and write the answers as rows in the project's lessons file:

1. **What worked**, and should stay as it is?
2. **What failed or caused friction**: rework, a surprise, a manual step, a slow review?
3. **Is it reusable**, or specific to this project's domain, data or people?
4. **Generalize it**: the rule, with project names and specifics removed.
5. **Where would it apply**: which stacks, profiles and kinds of project?
6. **Update or propose** a guard, a template, a skill step, a workflow gate or a standard.
7. **Validate it**: the guard fails on the old behaviour and passes on the new (mutate once, `validation.md`).
8. **Version and document it**: in the project, a lessons row with its guard; in the playbook, a changelog section.

## Two levels

| Level | Where it goes | Who decides | When |
|---|---|---|---|
| **The project** | A guard or a rule in the project's `AGENTS.md` `## This project`, a lessons row with its guard, its hit count and a review date | The owner, in the pull request | As soon as it's found |
| **The playbook** | A change to `core/`, a skill, a workflow, a template or an adapter, with a new version | The owner, after the promotion gate | Once it has held |

## The promotion gate

A lesson enters the universal playbook only when all of these hold, and the pull request shows each:
- **It held on two or more projects**, each with a lessons row naming the guard and its hit count. One project's lesson stays in that project.
- **It has an executable guard** (a test, a schema rule, a template field or a skill step) that failed on the old behaviour.
- **It's project-independent**: no names, domains or dates; written as "on a past project".
- **It's in the right layer**: a rule about tools goes in an adapter, not in `core/`.
- **The owner approves it**, and the changelog says what each project must do after upgrading.

**A defect in a skill isn't a lesson waiting for a second project.** One report is enough to fix a wrong step or a wrong trigger (`process/skill-quality.md`).

A lesson that recurs after its guard is moved to "did not hold" and its guard is redesigned (`process/scaling-and-measurement.md`, "Lessons"). A playbook rule that stops earning its place — no hits in a year, or more exceptions than projects following it — is proposed for removal the same way.

## Measuring it

The playbook is improving if, release over release, projects see less rework, fewer incidents of a kind already guarded, and fewer exceptions. Each project's status report carries those numbers against its baseline (`process/scaling-and-measurement.md`); the lessons-learned workflow is how a finding moves up.
