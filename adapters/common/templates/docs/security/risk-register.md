# {{PROJECT}} security risk register

The living list of security risks: what was found, what closed it, what's left, and when to look again. Dated review reports in this folder are snapshots. This register is the one kept up to date.

**Owner:** {{OWNER}}. **Last reviewed:** YYYY-MM-DD (report: `YYYY-MM-DD-security-review.md` in this folder). **Next review:** YYYY-MM-DD, before the busy season, or sooner after any change to who can call the database, the functions, the workflows or the hosting.

**The rules that keep these closed** are in the security baseline ADR. The stack's guard tests (`guard:secrets`, `guard:workflows` and the others its playbook adapter lists) enforce them on every pull request.

## How to use it

- **Statuses.** *Open*: being worked on. *Fixed*: closed in code, with evidence. *Mitigated*: reduced, not removed, with the residual stated. *Accepted*: left as it is on purpose, with the reason and a compensating control. *Verify*: believed fine, not yet confirmed. *Fixed (verified)*: a setting confirmed in a dashboard.
- **A new risk** gets the next ID (never reused), a severity, a link to the issue or PR that will close it, and a status.
- **When you close a risk,** set the status, link the PR or migration, add the date and any residual, and add a test if one can catch it coming back.
- **Accepted risks** are reviewed at every review date. If the reason no longer holds, reopen it.
- **Severity:** Critical, High, Medium, Low, Info. OWASP Top 10:2025, or the API Top 10:2023 where noted; write each ID with its edition (`A01:2025`). A register started before 2025 keeps its 2021 IDs, marked `:2021`, until each row is retagged.
- **Due** (security baseline rule 23): Critical and High within 1 day, Medium within 7 days, Low by the next Release. An open Critical or High blocks Release.
- **Expires** (rule 24): an accepted risk is the owner's decision and lapses after 30 days (High), 90 (Medium) or 180 (Low). Critical is never accepted. At expiry, fix it or accept it again with a fresh reason.

## Register

| ID | Risk | OWASP (with edition) | Sev. | Status | Due | Closed by | Date | Expires | Residual / notes |
|---|---|---|---|---|---|---|---|---|---|
| R-01 | {{e.g. anyone with the public key can flood the counting function and fill the disk}} | A06:2025 · API4:2023 | High | **Fixed** | YYYY-MM-DD | Migration NNN, PR #… | YYYY-MM-DD | — | Per-address limit …/min, daily cap …, shared cap …. Drops are counted in `event_drops`. |
| R-02 | {{e.g. Release has no required reviewer on this plan}} | A01:2025 | Low | **Accepted** | — | — | YYYY-MM-DD | YYYY-MM-DD | Compensating controls: owner-only actor check, main only, typed confirm word, bot-only push to production. |
| R-03 | The code scanner's packages have seven published advisories with no fix it accepts yet: five in `mcp`, two in `wcmatch` (`tools/sast/requirements.txt`) | A03:2025 | Low | **Mitigated** | — | The scan's job holds no secret and has a time limit | {{TODAY}} | — | The `mcp` ones need a server the scan never starts. The `wcmatch` ones could slow a scan, which then fails, not passes. The code host's alerts list them until a playbook version brings a scanner without them |
