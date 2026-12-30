# ADR-0004, round 2: resolution

**Input:** draft v2 ([draft-v2.md](draft-v2.md)) and four reports by fresh sessions: [developer](round2-developer.md), [security](round2-security.md), [SRE](round2-sre.md), [architect](round2-architect.md). All four said go, with nothing blocking.
**Output:** the final [ADR-0004](../../adr/0004-checkable-architecture.md), [REQ-009](../../requirements/REQ-009-checkable-architecture.md), [REQ-010](../../requirements/REQ-010-contracts-and-scans.md) and [REQ-011](../../requirements/REQ-011-settings-and-measures.md). Written by a resolver session that wrote neither the draft nor a report. There's no round 3.

## Summary

| | Accepted | Owner decision | Rejected | Total |
|---|---|---|---|---|
| Blocking | 0 | 0 | 0 | 0 |
| Should fix | 14 | 0 | 0 | 14 |
| Nice to have, and criteria | 13 | 0 | 0 | 13 |
| **Total** | **27** | **0** | **0** | **27** |

Two are accepted in part, and each row says what was declined: SRE-R2-02 (the step's place) and ARCH-R2-06 (which issue). No new owner decision; the wording of D1 and D3 changed, not their options' substance or the recommendations.

All 60 round-1 findings are closed by their reviewers, SRE-01 only if the owner picks D1 (a). The architect also closed ARCH-03 (blocking), carried from ADR-0001's review.

## Where two reviewers pulled apart: the order of the required job's steps

- **SEC-R2-02** wants the comparison and the analyzer **before** the project's own check. That check runs the pull request's code, which can rewrite the analyzer's rules on the runner. The reviewer did it: 1 finding became 0, with nothing marked unread.
- **SRE-R2-02** wants the comparison **after** the tests. A step runs only while the earlier ones passed, so one changed ruleset would leave every open pull request untested.

**The arrangement:** direct guards, comparison, analyzer, project's own check. Any failure fails the job, but none stops the later checks. The comparison runs on pull requests only.

**Why it meets both:**
- Security's concern is what ran *before* these steps. Only the playbook's own guards do, and they're control files.
- The SRE's concern isn't the order; it's that a failure *skips* what follows. With no skipping, the tests and the scan report whatever the comparison says. A push to `main` never runs the comparison, so it can't hold up publishing.
- **The one exception:** if the dependency guards fail, the analyzer isn't installed. Otherwise "nothing stops" would install a package just found to be too young or unhashed. The project's check still runs.

**What was declined:** only the SRE's test that "fails a comparison placed before the tests". **What's left:** a bad analyzer package could disturb the tests that run after it. The security reviewer accepted that: it finds no secret or token there, and the lockfile checks are the control on how it gets in.

This arrangement is the resolver's, and neither reviewer has read it. The owner may ask either to confirm rule 9's paragraph before accepting.

## Developer

| Finding | Severity | Outcome | What changed |
|---|---|---|---|
| DEV-R2-01 | Should fix | Accepted | Rule 6: an import that can't be resolved fails, and "a misread can't hide anything" is gone. REQ-009 AC-10 has each missed line as a fixture. It narrows two round-1 criteria: a spread isn't a property, and a `//` line holding `*/` or `${` isn't skipped |
| DEV-R2-02 | Should fix | Accepted | Prebuilt-only is asked of installs from `tools/sast/` alone (REQ-010 SEC-2). `guard:upgrade`'s own workflow has the line that would have broken (REQ-009 AC-2) |
| DEV-R2-03 | Should fix | Accepted | Rule 11: "as expected: yes or no" is cut. A date means the setting was right. REQ-011 SEC-1 refuses any other field |
| DEV-R2-04 | Should fix | Accepted | Rule 13: a rollback releases a commit older than the one live before it, and the bot's commits are left out. Both sequences are in REQ-011 AC-9 |
| DEV-R2-05 | Nice to have | Accepted | Header: "Amends" names ADR-0001 rule 3. Rule 1: the major release that turns every key on lists this one's setup as a hand step. REQ-009 AC-1 covers the standard's words |
| DEV-R2-06 | Nice to have | Accepted | Rule 12 and D3 say the two other stacks don't get the duration. Merged with ARCH-R2-03 |

Its note on Health's 10 minutes is SRE-R2-04.

## Security

| Finding | Severity | Outcome | What changed |
|---|---|---|---|
| SEC-R2-01 | Should fix | Accepted | Rule 11: the branches or tags a ruleset covers, and each rule with its settings. The five fixtures are in REQ-011 AC-1 and AC-2 |
| SEC-R2-02 | Should fix | Accepted | Rule 9 and §4: the order above. REQ-010 SEC-4 runs the rewriting test in the real order; REQ-011 AC-3 checks the comparison's place, and SEC-1 its token |
| SEC-R2-03 | Should fix | Accepted | D1 (a) and §9 say that Health's schedule can stop on a quiet public project |
| SEC-R2-04 | Nice to have | Accepted | Merged with DEV-R2-03 |
| SEC-R2-05 | Nice to have | Accepted | D3: only cloudflare-supabase's headers are checked, and nothing checks python-service's |
| SEC-R2-06 | Nice to have | Accepted | §9: the comparison detects, and can't block |
| SEC-R2-07 | Nice to have | Accepted | Rule 11: "who and what can write". REQ-011 AC-5 names people, deploy keys and apps. REQ-010 SEC-3 covers `--version` |
| SEC-R2-08 | Nice to have | Accepted | Rule 1: the setup steps end by turning the key on. Merged with DEV-R2-05 |

## SRE

| Finding | Severity | Outcome | What changed |
|---|---|---|---|
| SRE-R2-01 | Should fix | Accepted | Rule 11: in Health, settings have their own issue, commented on only when the difference changes. The five hours are REQ-011 AC-4 |
| SRE-R2-02 | Should fix | Accepted, in part | Rule 11: pull requests only, a short limit, one retry. The place is the arrangement above. REQ-011 AC-2 and AC-3 |
| SRE-R2-03 | Should fix | Accepted | §9 gives the order for a deliberate change, and what a rollback carries. REQ-011 AC-1 puts the order in the message, with no detail in public (SEC-1) |
| SRE-R2-04 | Criterion | Accepted | REQ-011 AC-4: its own limit, report and "timed out" line, inside the job's limit |
| SRE-R2-05 | Criterion | Accepted | An extra ruleset warns (REQ-011 AC-1). No rulesets on the plan, refused and timed out are told apart (AC-2). The key turns on after the last ruleset exists (AC-6) |
| SRE-R2-06 | Criterion | Accepted | REQ-011 AC-9: shares are of all trusted releases, rollbacks included; a release is live from its merge to production. AC-10: a move with no tag is printed |
| SRE-R2-07 | Criterion | Accepted | REQ-010 AC-5: the CI page says when a re-run is right |

## Architect

| Finding | Severity | Outcome | What changed |
|---|---|---|---|
| ARCH-R2-01 | Should fix | Accepted | Header: "Amends" names ADR-0001 rules 3 and 13, whatever D5 decides, and rule 12 under D5 (a). ADR-0001's own dated row is written on acceptance |
| ARCH-R2-02 | Should fix | Accepted | Rules 8 and 10 name who loads each new standard, and REQ-010 AC-3 and AC-6 check it |
| ARCH-R2-03 | Should fix | Accepted | Rule 12 and D3. No script for the other stacks |
| ARCH-R2-04 | Should fix | Accepted | §10: whichever of ADR-0002's build and this one comes second rebases |
| ARCH-R2-05 | Criterion | Accepted | REQ-011 AC-10 and AC-11: no net new line in either standard |
| ARCH-R2-06 | Criterion | Accepted, in part | Rule 11 now says where Health reports it. **Declined:** sharing Health's existing issue, because the SRE showed that it hides an outage. Its test, only "settings differ" in public, is REQ-011 SEC-1 |

## Wrong claims

Five were listed, all corrected: "never too little, so a misread can't hide anything" (rule 6); the file never says what's unprotected (rule 11, by cutting the field); (a) "can't stop unseen" (D1); "no token that can write anything" (§4: no **new** one); and "each pull request compares them", which is now true, because pushes don't.

## Changed while writing the requirements

Every numbered rule maps to at least one criterion, and none was too vague to write one for. To keep the ADR at its length, details that a criterion now holds were cut from it; no "Enforced by" and no security rule was.
