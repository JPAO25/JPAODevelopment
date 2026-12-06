# Work tracking: one tracker, closed on evidence

Decisions, requirements and evidence are files in the repo (principle 1). **Work in progress is not.** It lives in one tracker (the code host's issues by default; the CI adapter names it), because a status written into a file drifts the day nobody edits it. Each open item links to the files that define it and closes only when the evidence is in the repo.

## One tracker, a few labels

Every open piece of work is one issue. Nothing about where work stands is kept in a Markdown list, an ADR's body or a status note. The labels say what kind of item it is and what moves it.

| Label | Holds |
|---|---|
| `adr` | One issue per ADR, its action items as a checklist. Closed when the ADR is Complete |
| `ops` | Scheduled tasks, deploys, published data, the things that run by themselves |
| `model` | A number, rule or dataset behind a figure users act on, and each new test (`process/evidence-and-claims.md`) |
| `waiting-on-data` | A review that starts by itself once enough results come in. Its body says the count it waits for |
| `waiting-on-owner` | Needs the owner: a decision, a run on his machine, or a step only he can do |
| `parked` | Set aside by the owner, with what would bring it back |

A project may use other labels. If it does, it lists them in `AGENTS.md` `## This project`. Create them once (`gh api repos/<owner>/<repo>/labels -f name=… -f color=…`).

## Open, progress, close

- **Open** an issue for new work with a label, a dated status line at the top of the body ("**Status (2027-03-14):** …") and a checklist. Link it from its ADR's issue if it belongs to one. Search first: an issue can be closed but not deleted, so a duplicate stays forever.
- **Progress:** tick a checklist item with a dated note, or add a dated comment for a run, a check or a decision. Quote the evidence: the commit, the file, the figure.
- **Close** only on evidence that the issue's own closing condition is met: a merged commit, a report in the repo, a run whose output you read, or the owner's word in the session. Say what closed it. Use "not planned" for something the owner dropped.
- **Never close on an assumption.** "Should be fixed by #212" is not evidence; the check that shows it fixed is.
- **Never mark a scheduled run good without reading what it wrote.** Before saying a run pushed nothing, list the remote branches (`git ls-remote --heads origin`): a session's clone often fetches `main` only, and the run may have pushed to its own branch.
- **Blocked says what clears it**, and who can (`process/requirements-and-traceability.md`).

## Decisions made in chat

When the owner decides something in the session, record it **the same turn**:
1. a row in the project's **decision log** (date, decision, options he turned down, where it's carried out). The log is one file, `docs/decisions.md` by default, from `docs/templates/decision-log.md`; a project with its own name for it says so in `## This project`;
2. a dated note on the issue it affects;
3. if it changes how the product is built, stored, checked or shown, a dated row in that ADR's **Amendments** table (`process/decisions-and-reviews.md`).

A declined option also goes in the architecture doc's "Declined by the owner" table (`communication.md`).

## The "What's left" block

Every report to the owner that leaves anything open ends with one block, drawn from the open issues, so he sees everything outstanding in one read:

```markdown
## What's left

**Needs you**
- <decision>: impact, options, recommendation, decide by <date>   (process/requirements-and-traceability.md, "Escalations")

**Waiting on you**
- <owner action> (#nn): <the exact step or command>

**Left on the build**
- *Blocked by <thing>:* <item> (#nn), <item> (#nn)
- *Waiting on data:* <item> (#nn): <count now> of <count needed>

**Parking lot**
- <item> (#nn): <what would bring it back>
```

- **Needs you** is the playbook's escalation format: impact, at least two options, a recommendation, a decide-by date.
- **Waiting on you** is the `waiting-on-owner` label minus the decisions above.
- **Left on the build** is every other open issue, **grouped by what blocks it**, not by label.
- **Parking lot** is the `parked` label.
- A short answer with nothing open skips the block. A section with nothing in it says "None".

## What a session can't do

Write down, in `AGENTS.md` `## This project`, what an agent session cannot do in this project, so it asks instead of failing halfway or improvising a workaround. The usual list:

- push a tag, create a release, or upload a release asset;
- delete a branch, or change repository settings and rulesets;
- read a scheduled run's own summary (read its effect on the branches and the published data instead);
- anything on the owner's own machine, unless the session is linked to it;
- see a private account (a bank, a payment provider, or a sandbox account) the product talks to.

For each, the agent prepares the step, names it under **Waiting on you** with the exact command, and stops.

## Status notes and the handover

The tracker replaces status lists. Two kinds of note stay, because they hold what the tracker doesn't:
- **A handover** (`docs/handover.md`, optional): only what doesn't change day to day: where things live, standing rules, standing cautions and hard-won lessons. If a line would go stale within a week, it belongs in an issue.
- **Status notes** in the owner's project (`communication.md`): decisions made outside the repo, declined options, and lessons across sessions.
