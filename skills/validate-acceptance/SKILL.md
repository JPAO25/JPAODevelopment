---
name: validate-acceptance
description: "Decide whether a requirement is Done from its evidence: check every acceptance criterion against passing proof on the main branch, mark each Met, Unproven or Failed, and compute the requirement's status, never set it by hand. Use before closing a requirement or its issue, before a release that claims a feature, or when asked whether something is finished."
---

# Validate acceptance

A requirement is Done only when every acceptance criterion has passing evidence on `main` (`core/process/requirements-and-traceability.md`). This skill reads the evidence and computes the status, so nobody has to trust a claim.

**Read-only mode** (steps 1 to 4) reports the status and writes nothing. Another skill that only needs to know a status, such as **status-report**, uses this mode.

## Steps

1. **Read the requirement** and its criteria, including the security criteria, and the proof each one names.
2. **For each criterion, find its evidence on `main`**:
   - a **test**: it exists, it checks what the criterion says (read it), it passed in the newest run on `main` that ran it, and neither it nor the code it covers has changed since. A later run that skipped the tests (a docs-only merge) takes nothing away;
   - a **check by hand**: its checklist line has a date, who ran it and the result (the **close-out** skill keeps these);
   - a **review**: the review's record (its file, or the review section of the pull request) names the criterion, its verdict and the commit reviewed.
3. **Mark each criterion**:
   - **Met**: the evidence exists, checks the criterion, and passed on `main`;
   - **Unproven**: the code may well do it, but the named proof is missing, didn't run, or checks something else;
   - **Failed**: the proof ran and failed, or the behaviour contradicts the criterion.
4. **Compute the status**: Done if every criterion is Met; Partial if some are; Open if none are. When the only criteria left are proved by the check by hand, write `Partial (only the check by hand is left)`. Cancelled only by the owner's decision, recorded in the decision log.
5. **Write the evidence into the requirement**: the Evidence column (the test's name and the commit, or the check's date), and the status line, in a pull request: the close-out's, or its own.
6. **Close the issue only if Done**, once that pull request has merged, saying what closed it. Otherwise list what's missing for each Unproven or Failed criterion, and who can provide it.

## Output

The updated requirement file, the issue updated or closed, and a short table in the report: criterion, status, evidence, what's missing.

## Guardrails

Never mark a criterion Met from your own reading of the code, a passing test on a branch, or someone's say-so. A criterion that can't be proved as written goes back to the owner to be reworded, not quietly reinterpreted.
