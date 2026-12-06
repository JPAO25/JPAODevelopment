---
name: production-incident
description: Production is down, wrong or quietly failing in a project that follows the project playbook (use it instead of any general incident-response skill there): check production first, take the smallest undo, confirm recovery, then a blameless postmortem and fixes to runbooks and monitoring.
---

# Production incident

If the repository has its own `docs/runbooks/incident-response.md`, follow it where it differs (its kill switches and scheduled jobs are specific to the project).

## 0. The live-site check, first, whatever the alert says

For `https://<domain>/`, `https://www.<domain>/` and the main data file: HTTP 200, the page title names the product (or the JSON parses), and it isn't an Access or SSO sign-in page, a platform error (5xx, 1xxx) or a 403/429 interstitial.

```sh
for u in https://example.com/ https://www.example.com/ https://example.com/data/index.json; do
  printf '%s  ' "$u"; curl -s -o /tmp/b -w '%{http_code}  ' "$u"; grep -o '<title>[^<]*' /tmp/b | head -1 || head -c 80 /tmp/b; echo
done
```

The page title often names the broken layer at once: an Access page, a platform error, or the app. Tell the owner now if visitors are affected.

## 1. Triage (first 5 minutes)

| Severity | Means | Act |
|---|---|---|
| **Full outage** | Visitors can't use the site | Fix now, tell the owner now |
| **Partial** | One feature broken or wrong (bad data, a dead link-out) | Kill switch or roll back within the hour |
| **Silent** | Something quietly not happening (events dropped, a job failing, a missed nightly publish) | Find the scope, then fix in a PR |
| **Security** | A possible steered run, exposure, or unexpected push | the scheduled pipeline's runbook, then rotate secrets (project playbook: untrusted data pipeline, secrets rotation) |

**Check production first** (step 0).

## 2. Stop the harm, by the smallest undo

In order of preference:
1. **Undo the last live change** (delete the misapplied setting, flip a kill switch).
2. **Platform rollback** to the previous deployment.
3. **Release an older commit.**
4. **Pause the scheduled job** that writes bad data, and push the last good data through the gate.

Don't revert code that isn't the cause. That can break other environments.

## 3. Confirm recovery

Check from outside and in a browser: the live addresses, the data file, and the key flows (the smoke test). Look at telemetry for when events resumed.

## 4. Look for anything else

Check workflow runs since the last good state, unexpected pushes by the bot or the scheduled identity, the run records, and the transcript of any scheduled AI run.

## 5. Write the postmortem (same day)

Use `docs/templates/postmortem.md`, saved as `docs/security/YYYY-MM-DD-<slug>.md`. It's **blameless and specific**:
- **Summary:** what visitors saw, for how long (with times and zone), what wasn't involved, and what ended it;
- **Severity / Detected by / Written by;**
- **Impact:** visitors (with telemetry evidence), data, other environments;
- **Timeline:** a table, including the agent's own missteps ("the agent checks only staging");
- **Cause:** what's certain, and what can't be recovered and why;
- **Contributing factors**, numbered: instructions that didn't match the UI, missing checks, monitoring too slow, a risk the ADR didn't name;
- **What went well;**
- **Actions:** a table with each action's status (done in this PR / open, owner's choice).

Then update the risk register, `AGENTS.md` if a rule changes, the runbook that misled, and monitoring (frequency, coverage).

## Lessons already learned (don't relearn them)

- Check production after every live change, whatever it was meant for.
- Write runbook UI steps **field by field**, matching the form. Read the address back before saving.
- Monitoring must check every public address, hourly, and name what's in the way.
- Nothing applies migrations. Prove each one against the repo.
- Reusable workflows don't get secrets unless they're passed. A job that needs secrets gets its own job in its environment.
- Tests that time the runner fail on slow runners. Measure work, not milliseconds.
- Reproduce before fixing: rebuild the exact situation and see the old code fail on it. A fix made on reasoning alone was still wrong on a past project.
- Before saying a scheduled run did nothing, list the remote branches. It may have pushed to its own branch.
- Compare records by their own updated time, never a whole file by when it was made. On a past project a newer file held older records and hid the evening's data.

## Postmortem skeleton

```markdown
# Incident YYYY-MM-DD: <what visitors saw>

**Summary:** For about N minutes, HH:MM to HH:MM <TZ>, <who> saw <what>. <Cause in one sentence.> <What wasn't involved.> <What ended it.>
**Severity:** … **Detected by:** …, N minutes after it began. **Written by:** <agent>, with <owner>.

## Impact            (visitors, with telemetry evidence; data; other environments)
## Timeline (<TZ>)   (a table: include the agent's own missteps, plainly)
## Cause             (what's certain; what can't be recovered, and why)
## Why it happened   (numbered contributing factors)
## What went well
## Actions           (a table: action | done in this PR / open, owner's choice)
```
