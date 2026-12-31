# ADR-NNNN: {{Title, as a plain statement of the decision}}

**Status:** Proposed | Accepted (approved by the owner YYYY-MM-DD) | Accepted in part | Implemented (merged YYYY-MM-DD, not yet checked by hand) | Verified (checked by hand YYYY-MM-DD) | Complete (closed YYYY-MM-DD) | Superseded by ADR-NNNN | Rejected (YYYY-MM-DD: why) | Deprecated (built YYYY-MM-DD; new work uses …)
**Date:** YYYY-MM-DD
**Deciders:** {{OWNER}} (owner). Written with Claude.
**Builds on:** ADR-…, the review of …, `docs/…`
**Serves:** {{the charter goal}}; REQ-…
**Revisit when:** {{the event that would change this answer, for example "more than 10,000 users a day"}}
**Review by:** YYYY-MM-DD, or "none: {{why it never needs one}}"
**Amended by:** (none yet; dated rows in §15)
**Tracked in:** #nn

## 1. Context

What's true now, with evidence (numbers, incidents, file references). The problem in plain words. **What has to stay true** (constraints: security baseline, privacy promise, cost, free-plan limits).

## 2. Decision

**How the parts interact:** one Mermaid diagram, before the rules. Show the parts and how a request flows between them, including where it touches earlier ADRs. One flow, a few words per label, dotted arrows for side effects, the legend colours from the documentation standard.

```mermaid
flowchart LR
  a["Caller"] --> b["New part"] -.-> c["Earlier ADR's part"]
```

Numbered rules or steps. For each one, say **how it's enforced**: a test, a checklist item, a runbook step, a setting.

1. **…** *Enforced by* `tests/…`.
2. **…**

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: …** | Rejected: … |
| **B: … (chosen)** | … |

## 4. Security (against the baseline)

Who can call what, new hosts, secrets, what's stored, per-caller limits. New risks go in the register as R-nn.

**Threat model** (for anything with security stakes):

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| … | … | … | … | … |

## 5. Privacy

What's collected, how coarse, how long it's kept, and what visitors are told (any wording change needs the owner's approval).

## 6. Reliability

Time and iteration budgets, render-path timing, layout shift, failure modes, the **kill switch** (needs no deploy, survives redeploys), monitoring, rollback.

## 7. Accessibility

Contrast, focus, motion, labels, keyboard alternatives.

## 8. Measures

The question each new event answers, and what counts as success.

## 9. Consequences

What it costs, which false positives to expect, what it changes for other work.

## 10. Plan

A large decision is built in numbered steps, each its own pull request from the newest `main`. When the decision depends on an outside system the tests stand in for (a model, GitHub, a payment provider, a cloud account), the last phase is the check by hand.

| Phase | What | Exit condition | Who |
|---|---|---|---|
| 1 | … | … | … |
| Last (if it depends on an outside system) | Check by hand against the real thing | Every step of its checklist in `docs/adr/verify-by-hand.md` passed | Owner |

## 11. Requirements

Every numbered rule in §2 is carried by acceptance criteria, or says why not. Drafted while this ADR is Proposed (the **decompose-requirements** skill), and approved with it. Each requirement's Trace names this ADR and its rules. The docs guard checks this table once the ADR is Accepted, and that every requirement is Done, Cancelled or waiting only on the check by hand before it's Implemented, and Done or Cancelled before it's Verified.

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | REQ-… | AC-1, AC-2 | |
| 2, 3 | REQ-… | AC-1 | |
| 4 | No requirement: … (for example, already enforced by `tests/…`) | — | |

## 12. Reviews

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|
| SRE | go, with conditions | SRE-01: … | Done in #…: … |
| Developer | | | |
| Database | | | |
| Security | | | |
| UI/UX | | | |

## 13. Decisions for the owner

Every open question, with a recommendation. The owner answers them all before building starts; record the answers here with the date ("All four accepted as recommended on YYYY-MM-DD", or which differed).

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | …? | (a) … (b) … | (a), because … | |

## 14. References

- …

## 15. Amendments

Later owner decisions that narrow, extend or re-scope this decision without reversing it. One dated row each; the text above isn't rewritten. Build progress goes in the implementation notes below and runs go on the tracker issue, so this table doesn't become a work log. A reversal needs a new ADR.

| Date | Change | Carried out in |
|---|---|---|
| | | |

## 16. Implementation notes

One dated section per build step or follow-up, added when its pull request merges. Never rewrite the decision above; say here what turned out different and why.

### Step 1 (YYYY-MM-DD, #…)

What was built, and anything that differs from §2.

**Code review:** N findings (blocking, should fix, minor), each fixed with a test: … Left as they are, with why: …

**Known limits:** …
