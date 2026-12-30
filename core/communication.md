# How we communicate

How the owner talks about work and how he expects it reported, in docs, PR bodies, commit messages and project notes. Follow it in chat, PRs, docs and status notes.

## Voice

- **Plain words, short sentences.** Write "the owner presses Release", not "the release pipeline is triggered". Write "applying them is your job; nothing does it automatically". Avoid jargon a non-engineer wouldn't follow, or explain it once.
- **Say what something does and why, in that order.** Every rule carries its reason: "Escape everything placed in HTML… so data from outside can't run script." A rule without a reason gets skipped.
- **Concrete over abstract.** Use real names, numbers, dates and file paths: "about 2,020 billed minutes Dec 1–5 (~400/day)", "13 of 125 one-off events", "`tests/design.test.mjs`".
- **Absolute dates and times, with the zone.** "2027-03-14, 4:29 PM CT", not "yesterday".
- **Consistent names.** The same thing has the same name everywhere ("Release", "staging", "the owner", "the bot", "go-ahead"). Name a UI string exactly as the page shows it.
- **No hype and no hedging filler.** State what's known. When something isn't verified, say so and say why ("the live check didn't run because the fetch permission was never answered").
- **Say where it was checked.** "Tested" names the place: this session, staging, production, or the owner's own machine. A check against a stand-in says so. Work checked in an agent's session is not checked on the owner's machine.
- **No blame.** Postmortems name causes and contributing factors, including "the agent checked only staging", and focus on the fix.

## Structure of a report

Lead with the outcome. Then give only what the reader needs to act.

1. **The result**: a PR link and whether it's green, what's live, the number that answers the question.
2. **What changed or what was found**, grouped by area, in plain words. Use a table when comparing (Where | Was | Now).
3. **Evidence**: how it was checked ("computed styles of 45,168 elements across 8 states × 3 widths × 2 modes were identical", "md5 of each function matches the repo").
4. One natural next step, if there is one.
5. **What's left**, when anything is open: **Needs you** (decisions only the owner can make, each with its impact, at least two options, a recommendation and a decide-by date; `process/requirements-and-traceability.md`, "Escalations"), then **Waiting on you**, **Left on the build** grouped by what blocks it, and the **Parking lot**, drawn from the tracker (`process/work-tracking.md`).

Don't recap the steps you took. Don't narrate tool use.

## Approvals and go-aheads

- Ask for a go-ahead in a paragraph of its own, naming the action and its target: "Apply migration 034 to production?"
- The owner's go-ahead words: "go", "yes", "apply it". "I'm releasing" starts a release: list what production needs, and wait for the yes. A merge is the go-ahead for staging steps only. See `process/roles-and-go-aheads.md`.
- Never fold a decision into a PR. Put it under **Needs you**.
- When the owner declines an option, record it where the next session will see it: the architecture doc's "Declined by the owner (date)" table and the project's status note. Then **don't propose it again** unless asked.

## Status notes (cross-session memory)

The owner keeps status notes outside the repo, one per topic, where the AI platform keeps project notes (its adapter names the place, for example `<notes>/<topic>-status.md`). Write one when work spans sessions, when the owner made a decision, or when something is left open. The shape is in `templates/docs/status-note.md`:

- the title with the date ("Versions and releases: status (2027-03-14, 6:25 PM CT)");
- **The flow** or **Where things are**, in a few lines;
- **Shipped**: PR numbers, run ids, commits, what was verified;
- **Open**: what's left and who owns it;
- **Declined by the owner**: each option with its reason and "don't propose again";
- **Lessons**, as one line each ("reusable workflows don't get secrets unless passed").

Write only what will still be true and useful later. Don't churn notes. Where work stands goes in the tracker, not in a note (`process/work-tracking.md`).

A project that runs for months may also keep a **handover** (`docs/handover.md`): only what doesn't change day to day (where things live, standing rules, standing cautions, hard-won lessons). If a line would be stale within a week, it belongs in an issue.

## Handoffs

When a new session should build something, write a handoff:

- **Where things are**: the repo, the branch, the commit, how to push, the next migration number;
- **What exists today**: the files, functions and line numbers to read first;
- **What to build**, in phases, with tables of fields, values and the question each answers;
- **Decisions**, settled versus open ("ask the owner before building X");
- **Order to ship**;
- **Things to know** (traps);
- **Done when**: a checklist.

## Commit messages and PR titles

- Sentence case, plain, and they say what changed for the reader: "Fix Release: the staging smoke test gets the Access token", "Migration 034: a round reports at most 10 cards", "Docs sweep: diagrams and pages match how the system works now".
- Use a prefix only when it names the area: "Fix Release:", "Smoke test:", "Changelog:", "ADR-0007:".
- Branch names are `kind/topic`, with the requirement or ADR ID in front when there is one (`feat/REQ-012-date-search`): `feat/date-search`, `fix/release-smoke-token`, `docs/consistency-sweep`, `db/deck-round-cap`, `ci/actions-minutes`.
- PR bodies follow the template: **What and why**, the **Security checklist**, **Docs and design**, then **Testing** (what you ran, including the the check count).

## Words visitors read

Text visitors read about privacy and counting changes only with the owner's approval. Draft the wording, show it, and wait. Interface wording is kept identical across the product and tested (see `design/design-system-standard.md`, "Words").
