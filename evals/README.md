# Skill evaluations

Evidence that the skills trigger when they should and change what an agent does. How to run them is in the **skill-review** skill, step 3; when, in [`core/process/skill-quality.md`](../core/process/skill-quality.md).

| What | Holds |
|---|---|
| [`triggers.json`](triggers.json) | Requests in a user's words and the one skill that should load, or none |
| `<skill>/<case>/case.json` | One situation: what it's about (never shown to the session), the prompt, and assertions someone else marks true or false |
| `<skill>/<case>/files/` | What the session is given |

These need a model, cost money and vary from run to run, so they never run in the required check. The check only makes sure each case is well formed and names a skill that exists. Results go in the dated report of the review that ran them, never here.

Cases are made up: no private project, person or transcript. A defect reported in a skill becomes a case before the skill is fixed.
