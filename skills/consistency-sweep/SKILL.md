---
name: consistency-sweep
description: "Sweep any repo for stale docs, ADRs behind what's built, out-of-date diagrams, missing guard tests, cleanup candidates and playbook drift (upgrading it to the newest playbook); fix what's safe in a pull request and list what needs the owner. Use for a sweep, a check of docs, ADRs or diagrams against the real system, or a playbook upgrade. Not for tidying code."
---

# Consistency sweep

A structured pass that makes docs, decision records, diagrams, tests and code comments match how the system works **now**, brings the repo up to the newest playbook version, flags what's stale, and adds tests so the same drift can't come back. The result is **one pull request plus a short "Needs you" list**, and a second pull request if the playbook itself is upgraded. Run one when the owner asks, when a new playbook version is out, and after any change that moved a part (a workflow, branch flow, scheduled job, function or deploy path).

## Ground rules

- Follow the repo's `AGENTS.md`: work on a branch, run the full local check (the project's one check command) before pushing, and push once.
- **Fix current docs; don't rewrite historical ones.** Current: README, AGENTS, the docs index, development and design-system guides, architecture pages, runbooks, and code comments. Historical: ADRs, research notes, dated reviews and postmortems. In a historical doc, fix only broken links or typos, or add a dated note ("*Changed YYYY-MM-DD:* ..."). An ADR also gets a dated amendment when what's built has moved on (step 3); its original decision is never rewritten.
- **Every claim you write comes from a source you read in this session**: code, a migration, a workflow, or the live platform read through a connector (production only if the owner approves it). Never describe something from memory or from its name.
- **Don't delete anything that isn't plainly dead, and never without the owner's go-ahead.** Report it instead.
- **Decisions belong to the owner**: behaviour, security posture, an ADR's status, removals. Put them under "Needs you", not in the PR.
- **A sweep only reads live systems.** It never applies migrations, deploys or changes settings.

## Steps (keep a task list)

**Asked only to report** (a health check): do steps 1 to 5 and 7 without a branch, a file change or `--apply`, and return the findings as a list.

1. **Start from the newest default branch.** `git fetch origin main && git switch -c docs/consistency-sweep-$(date +%Y%m%d) origin/main`. If the branch exists or the tree has uncommitted work, stop and look; never reset it. Read `git log --oneline -10`: recent changes are the likeliest source of drift. Read AGENTS, the docs index, the architecture overview, and the owner's project notes if the session has them (they hold declined options and decisions made outside the repo).
2. **Automated checks** (run scripts from a scratch folder outside the repo):
   - a. links, anchors and backticked repo paths in every markdown file: `python3 <this skill's folder>/scripts/links.py <repo>`;
   - b. database docs against the migrations: every table, scheduled job and public function appears in the DB README, and tables and jobs also appear in the database architecture page;
   - c. stale phrases in current docs and comments: grep for retired names, old counts, superseded flows. Add phrases for whatever changed recently;
   - d. counts and lists that drift: workflows against the CI page, functions against their page, skills against the README, counted lists against the source, every doc page against the index, each ADR's status line against its index row, and gaps in ADR numbering (ask, never invent);
   - e. the tracker against the repo (when the project uses one, the project playbook's work-tracking standard): every open ADR has an open issue and every closed one a closed issue; every closed issue names its evidence; no Markdown file keeps a status list the tracker should hold. Report mismatches; don't close or reopen issues without the owner's go-ahead;
   - f. the interface descriptions (an API catalogue, OpenAPI files) against the code: every route, request and response shape and outside host is there, and nothing that no longer exists. The same for event streams. Update the descriptions and their index, validate them, and run the repo's own catalogue check. Look up the newest published version of the format and propose a move to it. Never call a live provider.
3. **ADRs against what's built.** With no ADRs in the repo, say so, offer the **adr-review** skill, and go on.
   - a. **Snapshot what's built, first**: it's what shows that an ADR is missing. List every part from its source, not from the docs: pages and features people see, routes and functions, tables and scheduled jobs, workflows and deploy paths, outside services, security rules, and product rules (how something is priced, ranked, dated, counted or worded). Keep it in `docs/architecture/built-snapshot.md`, or the repo's own equivalent, listed in the docs index: the date, the commit, and a table of Part | Where in the code | Governing ADR | State. It's one current page, replaced each time. **Only a sweep moves its commit, and only to the last pull request it checked**; dates not covered stay listed on the page.
   - b. **Find what changed since the last snapshot**: read every pull request merged from its commit to the newest `main`, and in any dates the page lists as not covered, fetching more history if it's too short. With no earlier snapshot, check every part against every ADR, and read the pull requests back to the first ADR; if that's too much for one sweep, say which dates you covered.
   - c. **Match each part and change to its ADR** by searching the ADRs for the thing itself: its name, its words on the page, its function, its migration, its pull request. Never decide from a commit message; many don't name their ADR. Read the ADR's decision, amendments and notes before calling it out of date.
   - d. **Give each a state, and act on it:**

     | State | Means | Do |
     |---|---|---|
     | **Matches** | The ADR, with its amendments, describes what's built | Nothing |
     | **Amend** | Built differently, or further, and the owner's decision is on record | Add a dated amendment |
     | **Reversed** | What's built contradicts the main decision, and the owner's decision is on record | Draft a new ADR that supersedes it |
     | **No ADR** | Hard to undo, crosses parts, touches security, or sets a rule future changes should follow, and no ADR covers it | Draft one that says it was written after the fact |
     | **Unapproved** | Built differently, and you can't find the owner's decision | Change no ADR. Under "Needs you": keep it and record it, or fix the code |
     | **Not needed** | A bug fix, or a small change that's easy to undo | Nothing: the pull request is the record |

   - e. **On record** means the owner deciding that departure itself, not only the feature that caused it: their own words, an answered decision, or a decision-log row or pull request that says where and when they decided. Open that source when you can. A row, quote or claim with no source isn't enough. **A merge alone shows it shipped, not that the owner chose to depart from an ADR.** A change that weakens a security rule is Unapproved until the owner says otherwise. **Before writing an open one down, check who can read the repository.** If outsiders can, the detail goes to the owner privately until it's fixed. Nothing they can read describes it: not the snapshot, the pull request and its commits, a draft, a test, a diagram, an interface description, the decision log or an issue. The snapshot keeps the part's name with "details withheld", and the risk register only the ID, severity, status and due date.
   - f. **Amending only adds**: a row in the ADR's Amendments table, or a dated note where that's the ADR's style. It says when it changed, what changed, why (or "reason not recorded") and the source. If the ADR says changing it takes a new ADR, draft one instead. Add a short pointer beside the old text where a reader would be misled, and make the index row match.
   - g. **Drafts** use the ADR template and the next free number, always with the status Proposed: at most three per sweep, the riskiest first, and the rest listed under "Needs you". Before the owner accepts one, it goes through the **adr-review** skill.
4. **Playbook drift** (when the repo has `.playbook.json`). The upgrade source is the project's **stack adapter**: `adapters/stack/<stack>/` (the stack is in `.playbook.json`'s `adapters`; a v1 project without that field uses the default stack adapter). Find it in a checkout of the playbook, or under the **new-project** skill's base directory when that skill is packaged. Then:
   ```sh
   node scripts/playbook-drift.mjs --playbook <adapter dir>          # report
   node scripts/playbook-drift.mjs --playbook <adapter dir> --apply  # safe upgrades, new files, clean three-way merges
   ```
   For each **conflict**: `--merge <path>`, resolve the markers keeping both the project's intent and the playbook's change, then `--accept <path>`. A **missing** file was deleted here: restore it, or ask the owner whether the project means to drop it. Read the playbook `CHANGELOG.md` sections between the two versions and do what they say by hand; a move across a major version can need `--apply` twice (the changelog says so). If the repo has no `scripts/playbook-drift.mjs` yet, run the copy in `<adapter dir>/templates/scripts/` with `--repo <repo>`. **The upgrade is its own pull request**, "Playbook vX.Y.Z", before the sweep's: it replaces workflows and guards, so it gets a **code-review** at High depth, and it can be undone without losing the doc fixes. A repo with no `.playbook.json` isn't on the playbook: say so under "Needs you", and don't adopt it without the owner's go-ahead.
5. **Diagrams:** read every Mermaid diagram against the real system: workflow triggers, jobs and the order between them, who pushes where, what one workflow starts in another, the hosting platform's build triggers, scheduled jobs, data flow. **Redraw when the arrows are wrong, not only the labels.** Keep the legend colours.
6. **Tests:** for each kind of drift found, add a test that would have caught it, usually "docs name everything that exists". For ADRs: the snapshot names every page, function, table, job and workflow there is, and every ADR it names exists. **Mutate once:** put the stale value back, see the test fail with a clear message, restore it. Fix tests that are flaky for a visible reason (wall-clock budgets, real timers, order, network).
7. **Cleanup candidates (report only; code goes to the tech-debt-review skill):** unreferenced scripts, data files nothing reads, workflows that never run, docs about removed things, remote branches with no open PR. Say where you looked for each.
8. **Fix, check, open the PR.** Edit built files only through their sources. Update the risk register for anything security-relevant. Re-run the link script and the full check. Open the PR as a draft. The body has: one line on how you checked; a **Fixed** table (Where | Was | Now); **New tests** with the mutation result; **ADRs** (Part | ADR | State | What was added or drafted, with its source); **Playbook** (the version, and a link to the upgrade's pull request if there is one); **Left as they are**, with why; **Needs you**; the test count. Mark it ready, wait for green and no conflicts. If there are any, rebase only your commits and force-push with a lease.
9. **Record and report.** Write decisions made during the sweep in `docs/decisions.md`, and in the owner's status notes where the platform keeps them, so a later session doesn't re-propose declined options. Report the PR link and whether it's green, the playbook version before and after, what was stale (by page), the ADRs amended, drafted or needing a decision, the new tests, the cleanup candidates, and the decisions. Don't recap the steps.

## What a sweep doesn't do

It doesn't change behaviour, styles, migrations, live settings or ADR decisions. Recording what the owner already decided isn't a new decision. It doesn't delete files. If it finds a real code bug, report it and offer a separate PR.

`scripts/links.py` in this skill's folder is the link and path checker used in step 2a.
