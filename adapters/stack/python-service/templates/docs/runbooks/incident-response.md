# Runbook: incident response

**When:** the service is down, slow or wrong. **Why:** a quiet failure costs more than a loud one.

1. **Check production first**: `/health`, and one real request.
2. **Smallest undo:** redeploy the last good tag, or turn off the feature's setting. It changes production, so an agent asks the owner first, naming the one action.
3. **Read the logs by request ID** for `request.failed` lines and their cause.
4. **Confirm recovery** on production, then write the postmortem the same day from `docs/templates/postmortem.md`, in `docs/security/`, with a guard for each cause.

**Worked if:** `/health` passes and the failing request now succeeds, on production.
