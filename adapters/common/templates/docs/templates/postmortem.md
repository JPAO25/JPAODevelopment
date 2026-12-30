# Incident YYYY-MM-DD: {{what visitors saw, in a few words}}

<!-- An open security hole isn't written up where outsiders can read it: keep this with the owner until the fix is live. -->

**Summary:** For about N minutes, roughly HH:MM to HH:MM {{TZ}}, {{who}} saw {{what}} instead of {{the product}}. {{The cause in one sentence.}} {{What wasn't involved (code, database, data).}} {{What ended it.}}

**Severity:** SEV1 | SEV2 | SEV3{{, silent or security if it was}}. **Detected by:** {{who or what}}, N minutes after it began. **Written by:** {{the agent}}, with {{OWNER}}.

**Production access:** on HH:MM, off HH:MM, checked YYYY-MM-DD from {{which sessions}} (or "not checked", or "not used").

## Impact
- **Visitors:** which pages and addresses, with telemetry evidence (the last event before, the first after).
- **Data:** lost or not, with evidence.
- **Other environments:** …

## Timeline ({{TZ}}, {{date}})
| Time | What happened |
|---|---|
| HH:MM | … |
| HH:MM | **The outage begins** |
| HH:MM | … (include the agent's own missteps, plainly) |
| HH:MM | **The outage ends** |
| HH:MM | Recovery confirmed from outside and in a browser |

## Cause
What's certain. What can't be recovered, and why (for example, a connector without permission to read the audit log).

## Why it happened (contributing factors)
1. **Instructions didn't match the tool.** …
2. **No check of production in the steps.** …
3. **Checks covered only the environment being changed.** …
4. **The design didn't name the risk.** …
5. **Monitoring was too slow or too narrow.** …

## What went well
- …

## Actions
| Action | Status |
|---|---|
| Runbook: … field by field, and a live-site check after every save | Done in this PR |
| Monitoring: … hourly, every address, names what's in the way | Done in this PR |
| `AGENTS.md`: … | Done in this PR |
| Risk register R-nn | Done in this PR |
| … | Open; the owner's choice |
