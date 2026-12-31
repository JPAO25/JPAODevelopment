# REQ-012: Every skill is reviewed, benchmarked and registered

**Status:** Done (computed from the evidence below on 2026-12-30, never set by hand)
**Owner:** the owner. **Priority:** Must. **Release:** v4.0.0.
**From:** [ADR-0008](../adr/0008-governed-skills.md). Written after the build, on 2026-12-30, because the ADR was merged without it.

## Why

The first independent assessment found 128 problems in 19 skills that had passed every check. A skill should justify its existence, show that it helps, and be looked at again.

## Acceptance criteria

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | A code-review skill covers pull requests, reading the repository as well as the diff, at a depth set by risk; independent-review keeps designs and stated numbers | `guard:contracts`; the `code-review` and trigger cases in `evals/` | Met: #67 |
| AC-2 | A skill-review skill repeats the assessment: blind assessors, a benchmark, a separate reviewer, a record | `guard:contracts`; [the first assessment](../research/2026-12-30-skill-assessment/README.md), with its limits | Met: #67 |
| AC-3 | Every skill has a row in `skills/register.json` with why it exists, its measure, last verdict and next review. A skill changed without a recorded review or reason fails the check | `guard:skill-register`, broken on purpose in `guard:guard-checks` | Met: #67 |
| AC-4 | A review is due at most 12 months after the last, 6 where the skill reaches T2 or T3. A passed date warns, and the release steps say to clear it first | `guard:skill-register`; release steps in `AGENTS.md` | Met: #67 |
| AC-5 | An Implemented ADR may have a requirement that waits only on the check by hand | `guard:trace` in the three stacks and here | Met: #67 |
| AC-6 | The security baseline names the 2026 edition of the list of risks for language-model applications | Review of `core/` | Met: #67 |
| AC-7 | Every problem the first assessment found is fixed, or rejected with a reason | [The assessment](../research/2026-12-30-skill-assessment/README.md), "The rest, finished the same day" | Met: #67, #68, #70 |
| AC-8 | The required check runs no model; it only proves the cases are well formed | `scripts/validate.py` reads the cases and starts nothing | Met: #67 |

**Not claimed:** the benchmark is one run per case, so it shows clearer triggers but no measured gain in review quality.

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0008](../adr/0008-governed-skills.md) |
| Tests | [The register's check](../../scripts/skill_register.py), [the repository's check](../../scripts/validate.py), [the cases](../../evals/README.md) |
