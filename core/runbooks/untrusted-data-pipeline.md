# Runbook: a scheduled AI or scraping pipeline (untrusted data)

How to run a scheduled AI agent task that reads the web and updates the site's data, without letting web content steer code, secrets or production.

## The design

```mermaid
flowchart LR
  task["Scheduled agent task<br/>skills per lane, no connectors"] -- "every tool call" --> guard["Fetch guard hook<br/>runs production's copy<br/>allowlist, robots, budgets"]
  guard -- allowed --> web["Registered sources only"]
  task -- "writes data file only" --> dbranch["refresh branch"]
  dbranch --> signal["Signal workflow<br/>no permissions, no checkout"]
  signal -- "workflow_run (main's copy)" --> gate["Data gate<br/>validate, ids, new-host hold,<br/>rebuild, test"]
  gate -- "bot" --> main["main → staging"]
  gate -- "bot, data files only,<br/>tested with production's code" --> prod["production → live"]
  gate -. "fails" .-> issue["Issue labelled refresh / security"]

  classDef auto fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef gh fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef fail fill:#FAECE7,stroke:#993C1D,color:#4A1B0C
  class task,guard,web auto
  class dbranch,signal,gate,main,prod gh
  class issue fail
```

**The rules:**
1. **The task writes one file to one branch.** Never `main` or `production`, never workflows or code.
2. **Every fetch goes through a guard** (a PreToolUse hook). It runs the guard **from the released `production` branch**, never from the agent's clone, so the allowlist can't be edited by the run. A crash, hang or garbage output is a **deny**, never a fall-through to a prompt.
3. **Sources are registered.** Each host was opened by a person and confirmed as the organizer's own. Adding one is a PR and a security decision. The allowlist is generated from the registries and tested.
4. **The data branch triggers a signal-only workflow**: no permissions, no secrets, no checkout (a push runs the pushed commit's workflow files). The real gate runs through `workflow_run`, which always uses `main`'s definition.
5. **The gate validates** against the published version: the schema, http(s)-only links, sudden drops, and **new link hosts held** for a person. Then it assigns permanent ids, rebuilds and tests, and publishes to `main` and production's data files only.
6. **Run records:** every run writes what it denied and why. Alarm reasons open a `security` issue.
7. **Skills per lane** (one per kind of source), each writing one **candidate envelope** schema, checked by a shared validator. Trial runs go to a `*-trial` branch that's checked and never published.
8. **Missed-night alert:** a daily check that `main` and `production` both carry today's data.
9. **The task's instructions are a file in the repo** (`docs/runbooks/` or the project's procedures folder). The scheduled task's prompt only says to read and follow that file, so a change to the task is a reviewed change to the file.
10. **Every run states its date, its time zone and the tools it had** at the top of its run record. On a past project one run had no code-host tool at all, and another took the UTC date as today.
11. **Compare records by their own updated time**, never a whole file by when it was made: an older file can hold newer rows.
12. **A run's output is read before it's called good** (`process/work-tracking.md`). If it seems to have pushed nothing, list the remote branches first: it may have pushed to its own branch.

## When something looks wrong

Steps 1, 2 and 5 change production: an agent asks the owner first, naming the one action.

1. **Stop the next run:** pause the scheduled task.
2. **Fix what visitors see:** correct or remove the bad item in the data file on the data branch, or push the previous night's file. The gate publishes it.
3. **Check the live site** (the **production-incident** skill, step 0).
4. **Look for anything else the run did:** Actions runs on the data branch other than the signal, pushes by the run's identity to any other branch, bot pushes that don't match a gate run or a Release, the run record, and the transcript.
5. **Rotate** if anything ran outside the plan: the bot key, the scheduled session's credential. Confirm the `publish` environment is `main` only and repo workflow permissions are read-only.
6. **Resume and record:** fix the cause (registry, guard, prompt), release, resume, and add it to the risk register.

## Kill switches (each one change, none needs the pipeline's cooperation)

| To stop | Do | Takes effect |
|---|---|---|
| Publishing at all | Pause the scheduled task. The site keeps the last data, and the daily check reports missed nights | Immediately |
| Snapshot or cache reads | Delete the cache branch, or disable its workflow | Next run |
| Skipping unchanged sources | Replace the state file with an empty one in a PR, then Release | Next run after the Release |
| A guard or wrapper change | Release the previous `production` commit | Next run |

Keep a ready "revert" PR as a draft for any risky mode switch, so going back is a merge plus a Release.
