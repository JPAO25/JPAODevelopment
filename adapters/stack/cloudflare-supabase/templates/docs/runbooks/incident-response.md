# Runbook: incident response

## 1. Triage (first 5 minutes)

| Severity | Means | Act |
|---|---|---|
| **SEV1** | Visitors can't use the site, or data is exposed | Tell the owner now, with the undo you recommend |
| **SEV2** | One feature broken or wrong (bad data, a dead link-out) | The same, within the hour |
| **SEV3** | Minor, or internal only | Fix in a PR |

**Open an issue, and the owner puts the label `incident` on it.** Close it by hand when users are well again, not from a pull request: a merge isn't live yet. If outsiders can read it and it's about an open security hole, it says only that there is an incident. The delivery measures count only issues the owner labelled, from their opening to their last close.

Two kinds change what comes first, at any severity. **Silent** (events dropped, a job failing, a missed nightly publish): find how long and how much. **Security** (a possible steered run, exposure, or unexpected push): copy the logs and run records somewhere safe, ask to revoke the credential at its issuer, contain, then rotate secrets (project playbook: untrusted data pipeline, secrets rotation).

**Check production first** ([live-site check](live-site-check.md)). Read the page title: it often tells you the layer at once (an Access page, a platform error, or your app).

## 2. Stop the harm, by the smallest undo

**Each of these changes production, so the owner approves it first.** An agent asks for one action on one target, with who is affected and what it costs visitors, and never acts alone. If the agent carries it out, you stop other agent threads first, switch production access on for that one session, and disconnect it at the account afterwards ([production access](migrations.md)). Write both times in the postmortem.

In order of preference:
1. **Undo the last live change** (delete the misapplied setting, flip a kill switch).
2. **Platform rollback** to the previous deployment, unless a contract migration has reached production since: the old code needs what it removed.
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
- **Timeline:** a table, including the agent's own missteps ("Claude checks only staging");
- **Cause:** what's certain, and what can't be recovered and why;
- **Contributing factors**, numbered: instructions that didn't match the UI, missing checks, monitoring too slow, a risk the ADR didn't name;
- **What went well;**
- **Actions:** a table with each action's status (done in this PR / open, owner's choice).

An open security hole isn't written up where outsiders can read it: keep that postmortem with the owner until the fix is live.

Then update the risk register, `AGENTS.md` if a rule changes, the runbook that misled, and monitoring (frequency, coverage).

## Lessons already learned (don't relearn them)

- Check production after every live change, whatever it was meant for.
- Write runbook UI steps **field by field**, matching the form. Read the address back before saving.
- Monitoring must check every public address, hourly, and name what's in the way.
- Nothing applies migrations. Prove each one against the repo.
- Reusable workflows don't get secrets unless they're passed. A job that needs secrets gets its own job in its environment.
- Tests that time the runner fail on slow runners. Measure work, not milliseconds.
