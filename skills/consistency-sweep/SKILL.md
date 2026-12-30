---
name: consistency-sweep
description: "Sweep any repo for stale docs, out-of-date diagrams, missing guard tests, cleanup candidates and playbook drift (upgrading it to the newest playbook); fix what's safe in a pull request and list what needs the owner. Use for a sweep, a docs or diagram check, or a playbook upgrade. Not for tidying code."
---

# Consistency sweep

A structured pass that makes docs, diagrams, tests and code comments match how the system works **now**, brings the repo up to the newest playbook version, flags what's stale, and adds tests so the same drift can't come back. The result is **one pull request plus a short "Needs you" list**, and a second pull request if the playbook itself is upgraded. Run one when the owner asks, when a new playbook version is out, and after any change that moved a part (a workflow, branch flow, scheduled job, function or deploy path).

## Ground rules

- Follow the repo's `AGENTS.md`: work on a branch, run the full local check (the project's one check command) before pushing, and push once.
- **Fix current docs; don't rewrite historical ones.** Current: README, AGENTS, the docs index, development and design-system guides, architecture pages, runbooks, and code comments. Historical: ADRs, research notes, dated reviews and postmortems. In a historical doc, fix only broken links or typos, or add a dated note ("*Changed YYYY-MM-DD:* ...").
- **Every claim you write comes from a source you read in this session**: code, a migration, a workflow, or the live platform read through a connector. Never describe something from memory or from its name.
- **Don't delete anything that isn't plainly dead, and never without the owner's go-ahead.** Report it instead.
- **Decisions belong to the owner**: behaviour, security posture, an ADR's status, removals. Put them under "Needs you", not in the PR.
- **A sweep only reads live systems.** It never applies migrations, deploys or changes settings.

## Steps (keep a task list)

**Asked only to report** (a health check): do steps 1 to 4 and 6 without a branch or `--apply`, and return the findings as a list.

1. **Start from the newest default branch.** `git fetch origin main && git switch -c docs/consistency-sweep-$(date +%Y%m%d) origin/main`. If the branch exists or the tree has uncommitted work, stop and look; never reset it. Read `git log --oneline -10`: recent changes are the likeliest source of drift. Read AGENTS, the docs index, the architecture overview, and the owner's project notes if the session has them (they hold declined options and decisions made outside the repo).
2. **Automated checks** (run scripts from a scratch folder outside the repo):
   - a. links, anchors and backticked repo paths in every markdown file: `python3 <this skill's folder>/scripts/links.py <repo>`;
   - b. database docs against the migrations: every table, scheduled job and public function appears in the DB README, and tables and jobs also appear in the database architecture page;
   - c. stale phrases in current docs and comments: grep for retired names, old counts, superseded flows. Add phrases for whatever changed recently;
   - d. counts and lists that drift: workflows against the CI page, functions against their page, skills against the README, counted lists against the source, every doc page against the index, each ADR's status line against its index row, and gaps in ADR numbering (ask, never invent);
   - e. the tracker against the repo (when the project uses one, the project playbook's work-tracking standard): every open ADR has an open issue and every closed one a closed issue; every closed issue names its evidence; no Markdown file keeps a status list the tracker should hold. Report mismatches; don't close or reopen issues without the owner's go-ahead.
3. **Playbook drift** (when the repo has `.playbook.json`). The upgrade source is the project's **stack adapter**: `adapters/stack/<stack>/` (the stack is in `.playbook.json`'s `adapters`; a v1 project without that field uses the default stack adapter). Find it in a checkout of the playbook, or under the **new-project** skill's base directory when that skill is packaged. Then:
   ```sh
   node scripts/playbook-drift.mjs --playbook <adapter dir>          # report
   node scripts/playbook-drift.mjs --playbook <adapter dir> --apply  # safe upgrades, new files, clean three-way merges
   ```
   For each **conflict**: `--merge <path>`, resolve the markers keeping both the project's intent and the playbook's change, then `--accept <path>`. A **missing** file was deleted here: restore it, or ask the owner whether the project means to drop it. Read the playbook `CHANGELOG.md` sections between the two versions and do what they say by hand; a move across a major version can need `--apply` twice (the changelog says so). If the repo has no `scripts/playbook-drift.mjs` yet, run the copy in `<adapter dir>/templates/scripts/` with `--repo <repo>`. **The upgrade is its own pull request**, "Playbook vX.Y.Z", before the sweep's: it replaces workflows and guards, so it gets a **code-review** at High depth, and it can be undone without losing the doc fixes. A repo with no `.playbook.json` isn't on the playbook: say so under "Needs you", and don't adopt it without the owner's go-ahead.
4. **Diagrams:** read every Mermaid diagram against the real system: workflow triggers, jobs and the order between them, who pushes where, what one workflow starts in another, the hosting platform's build triggers, scheduled jobs, data flow. **Redraw when the arrows are wrong, not only the labels.** Keep the legend colours.
5. **Tests:** for each kind of drift found, add a test that would have caught it, usually "docs name everything that exists". **Mutate once:** put the stale value back, see the test fail with a clear message, restore it. Fix tests that are flaky for a visible reason (wall-clock budgets, real timers, order, network).
6. **Cleanup candidates (report only; code goes to the tech-debt-review skill):** unreferenced scripts, data files nothing reads, workflows that never run, docs about removed things, remote branches with no open PR. Say where you looked for each.
7. **Fix, check, open the PR.** Edit built files only through their sources. Update the risk register for anything security-relevant. Re-run the link script and the full check. Open the PR as a draft. The body has: one line on how you checked; a **Fixed** table (Where | Was | Now); **New tests** with the mutation result; **Playbook** (the version, and a link to the upgrade's pull request if there is one); **Left as they are**, with why; **Needs you**; the test count. Mark it ready, wait for green and no conflicts. If there are any, rebase only your commits and force-push with a lease.
8. **Record and report.** Write decisions made during the sweep in `docs/decisions.md`, and in the owner's status notes where the platform keeps them, so a later session doesn't re-propose declined options. Report the PR link and whether it's green, the playbook version before and after, what was stale (by page), the new tests, the cleanup candidates, and the decisions. Don't recap the steps.

## What a sweep doesn't do

It doesn't change behaviour, styles, migrations, live settings or ADR decisions. It doesn't delete files. If it finds a real code bug, report it and offer a separate PR.

`scripts/links.py` in this skill's folder is the link and path checker used in step 2a.
