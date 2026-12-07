# Principles

Thirteen principles sit under every standard in this playbook. Each one names what enforces it, because a principle with nothing behind it is only a hope. If you keep one page, keep this one.

| # | Principle | Why | Enforced by |
|---|---|---|---|
| 1 | **If it matters, it's written down where the next person looks.** Code, config, decisions, requirements, evidence, diagrams and runbooks are text files under version control. Work in progress is an issue in one tracker that links to those files and closes only on their evidence. A fact that lives only in someone's head or a chat thread doesn't exist. | The next session, person or agent starts from the files and the tracker, not from memory. A status typed into a file drifts the day nobody edits it. | `guard:docs`: `docs/README.md` indexes every page; the tracker (`process/work-tracking.md`); status notes (`communication.md`) |
| 2 | **A rule in a doc is a hope; a rule in code is a guarantee.** What must always happen is a ruleset, a required check, a schema or a test. Write the rest down. | Prompt-only and doc-only rules get skipped, then fixed in prose, then skipped again. | `guard:enforced-by`: every rule names its guard or says review; guard tests in the check, mutated once (`validation.md`) |
| 3 | **The owner decides; everyone else prepares.** Behaviour, security, cost, removals and an ADR's status need the owner's go-ahead. | Speed where it's safe, a person where it matters. | `guard:workflows`: Release is owner-only; review: `process/roles-and-go-aheads.md` |
| 4 | **`main` is always releasable, and nothing reaches users without staging.** Short branches, required checks, a red `main` is everyone's first job. | Building on red compounds failures. | `guard:workflows`: Release guards; review: the "Protect main" ruleset (`process/sdlc.md`) |
| 5 | **One owner per thing.** Every file area, decision, requirement and risk has one accountable owner, named in the repo. | Shared ownership is no ownership. | review: `AGENTS.md`, the risk register, RACI once there's a team (`process/requirements-and-traceability.md`) |
| 6 | **Evidence over claims.** "Done" is a merged commit with passing checks against written acceptance criteria. Merged is Implemented; met-the-real-thing is Verified. | A status update is a claim; a commit hash and a passed check are evidence. | `guard:adr-trace`: an ADR is Implemented only when its requirements are Done; review: the Definition of Done, the **close-out** skill |
| 7 | **Decide once, write it down, link it.** Hard-to-undo choices get an ADR; every change links to the requirement or decision it serves; declined options are recorded. | Nobody re-litigates what was settled. | `guard:adr-trace`; review: `process/decisions-and-reviews.md`, the PR template |
| 8 | **Secure by default, open by exception.** Least privilege, no secrets in the repo, pinned dependencies, and every exception recorded with an owner and an expiry. | Most risks share one cause: a convenient default left in place. | `guard:secrets`, `guard:workflows`, `guard:db-grants`; review: `security/security-baseline.md` |
| 9 | **Small batches, fast feedback.** Small tasks, one PR each, fast tests while working and the full check before pushing. | Small batches flow; big ones stall in review. | review: `process/scaling-and-measurement.md`, test tiers (`validation.md`) |
| 10 | **Design for parallel work.** One file per record, IDs from one source, no giant hot files. | Many hands (or agents) on one file is a one-lane road. | review: `process/scaling-and-measurement.md` |
| 11 | **Measure, then change.** A few numbers with a dated baseline; judge every process change against them. | Opinions about process are cheap; numbers aren't. | review: `process/scaling-and-measurement.md` |
| 12 | **Fail loud inside, fail safe outside.** When something breaks, its owner hears at once, with what failed, where, and what clears it. Users see a plain, safe message. Nothing fails silently. | A silent failure costs more than a loud one, because nobody starts fixing it. | review: `process/fail-loud-and-observability.md`, the Health workflow |
| 13 | **A stated figure carries its evidence.** A number people act on is shown with its test status and worst case. It's planned before it's tested, reproduced by someone else, and changed only by a path fixed in advance. | Code can pass every test while the number it states is wrong. | review: `process/evidence-and-claims.md`, the model register, a quoted-figures guard |

## How the principles reach a project

- **The standards** in this skill turn each principle into rules with reasons.
- **The scaffold** (the **new-project** skill) turns the checkable rules into guard tests, workflows and templates that pass on day one.
- **The procedures** (the other skills) carry them through the moments that matter: a migration, a Release, an incident, a review, a close-out, a sweep.
- **A lesson** that teaches a new rule becomes a guard, not a paragraph (`process/scaling-and-measurement.md`, "Lessons").

## Thresholds are defaults

Numbers in this playbook (task size caps, finding deadlines, risk-acceptance expiries, the WIP limit, severity response times) are defaults that held up on past projects. A project changes them in its `AGENTS.md` `## This project` section, with a reason, and keeps them in one place.
