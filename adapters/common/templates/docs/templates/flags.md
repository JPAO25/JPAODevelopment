# Release toggles

Switches that hold back work which isn't finished or isn't trusted yet. Each one is temporary: it has an owner and a date by which it's gone. To start using them, copy this file to `docs/flags.md`, list it in `docs/README.md`, replace the example row, and set `"flags": true` under `optIns` in `.playbook.json`.

From 14 days before a toggle's date, the check warns. After it, Health and Release fail where the project has them, and name the toggle and its owner. Then remove the toggle and the code it no longer needs, or ask the owner to approve a new date.

**A permanent kill switch isn't a toggle.** It stays for good, so don't list it here: name it in the runbook that uses it.

## Toggles

| Toggle | What it holds back | Where it's read | Owner | Added | Expires |
|---|---|---|---|---|---|
| new-search | The new search page, for everyone but the team | `config/environments.json` | {{OWNER}} | YYYY-MM-DD | YYYY-MM-DD |
