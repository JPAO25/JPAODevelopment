---
name: status-report
description: Report a project's status from evidence: what shipped, what's in progress, what's blocked and on whom, risks and their deadlines, and the decisions waiting on the owner, drawn from the tracker, the repository and CI, ending with the What's left block. Use for a weekly or on-request status, before a planning session, or when the owner asks where things stand.
---

# Status report

Where the project stands, built from evidence read in this session, never from memory or from a status someone typed. The reporting standard is `core/communication.md`; the tracker rules are `core/process/work-tracking.md`.

## Steps

1. **Pick the period**: since the last report, or the dates the owner names. Say the date and time zone at the top, and the tools this session had.
2. **Gather from the sources of truth**:
   - **shipped**: releases and their changelog sections, and merged pull requests with what each served (requirement, ADR or risk);
   - **in progress**: open issues and pull requests, each with its last movement;
   - **blocked**: what each is waiting on, and who can clear it;
   - **health**: the check on `main`, the last production smoke test, open health issues, and a `production` commit with no `v*` tag (a Release whose tagging failed);
   - **risks**: open findings with their deadlines, accepted risks near expiry, exceptions near expiry, debt rows past review;
   - **requirements**: status computed from evidence (the **validate-acceptance** skill), not from a field.
3. **Flag what's stuck**: anything with no movement in five working days, every blocked item without a named next step, and any deadline already passed. List each playbook guard the project still has off (an opt-in key not set in `.playbook.json`), with the key that turns it on.
4. **Measure against the baseline** the project tracks (`core/process/scaling-and-measurement.md`): lead time, rework, failed releases, cost per accepted task where the project measures it.
5. **Write it for the owner**: the outcome first, in plain words, with every figure linked to where it came from.

## The report

Shipped · In progress · Blocked · Health · Risks and deadlines · Numbers against the baseline, then the **What's left** block: **Needs you** (decisions, each with options and a recommendation), **Waiting on you**, **Left on the build** (grouped by what blocks it), **Parking lot**. Say where each check ran. Leave a status note where the AI adapter keeps them, so the next session starts from it.

## Guardrails

Report only: no closing, reopening or relabelling issues without the owner's go-ahead. A number without a source isn't reported. Bad news goes first, not last.
