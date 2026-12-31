# REQ-NNN: {{Title, as what a user can do}}

**Status:** Open | Partial | Partial (only the check by hand is left) | Done | Cancelled (computed from the evidence below, never set by hand)
**Owner:** {{OWNER}}. **Charter goal:** G… **Priority:** {{Must | Should | Could}} **Release:** {{vX.Y or "unplanned"}}
**From:** {{who asked, and where: an issue, feedback, a review finding}}

## Why

{{One or two sentences: the user, the need, and the goal it moves.}}

## Acceptance criteria

Each criterion is a checkable statement with its proof. The requirement is Done when every row has passing evidence on `main`.

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | {{e.g. a search for "Mar 12" shows only events on that date}} | {{`tests/core.test.mjs`: "search by date"}} | {{PR #…, passing on `main` at `…`}} |
| QAS-01 | {{a quality scenario: the trigger, the response and a number, e.g. "100 people search at once: 95% see results within 1 second"; delete the row if none applies}} | {{a load test, a budget guard, a check by hand}} | — |
| AC-2 | … | {{the check by hand in `docs/adr/verify-by-hand.md`, or a review}} | — |

## Security acceptance criteria

Fill this in if the requirement touches access, data, input, secrets, outside services or a workflow; otherwise write "None: touches none of these". The questions are in the playbook's `core/security/security-testing.md`.

| ID | Who may and may not | Input accepted and refused | Limits per caller | Data stored, how long, who reads it | Sent outside, to whom | When it fails | Proof | Evidence |
|---|---|---|---|---|---|---|---|---|
| SEC-1 | | | | | | | | |

## Ready to start (Definition of Ready)

- [ ] Every criterion has its proof named
- [ ] One owner
- [ ] Small enough: about 6 files and 2 criteria per task, or split into tasks below
- [ ] Dependencies named, none blocked
- [ ] A design note or ADR if it touches an interface, data or security
- [ ] Security acceptance criteria filled in, or "None" with the reason

## Trace

| Kind | Link |
|---|---|
| Decision | ADR-…, rule(s) … (the ADR's Requirements table lists this requirement back) |
| Pull requests | #… |
| Tests | `tests/…` |
| Depends on | REQ-… |

## Notes

{{Dated notes. A change to the criteria after work started says what changed and why.}}
