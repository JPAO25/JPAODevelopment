# Runbook: {{what this does}}

**Use this when:** {{the trigger: an issue label, an alert, a request}}.
**Who:** {{owner / agent}}. **Go-ahead needed:** {{what counts}}.

## Why this page exists

{{The incident or lesson behind it, in two or three sentences, with the date.}}

## When

| Step | Where (environment) | The go-ahead |
|---|---|---|
| 1. … | Staging | The merge |
| 2. … | Production | The owner says so in the session |

## How

1. **{{Step}}.** Exact command or UI path, field by field, matching the form:
   ```sh
   …
   ```
2. **Read it back before saving.** {{What to compare}}.
3. …

## Checks after

- **{{What}}:** {{how}}. Expected: {{result}}.
- **The live site:** the production addresses and the data file answer with the product (`live-site-check.md`).
- **Record it** in the PR or tell the owner: {{what to record}}.
- **Worked if:** {{what the person running it sees when it worked: the line that prints, the page that shows}}.

## Security, every time

- …

## If something fails

| Message or symptom | What to do |
|---|---|
| … | … |

## Undo

{{The smallest undo, and what it doesn't undo.}}
