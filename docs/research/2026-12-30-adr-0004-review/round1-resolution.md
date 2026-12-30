# ADR-0004, round 1: resolution

**Input:** draft v1 ([draft-v1.md](draft-v1.md)) and four blind reports: [developer](round1-developer.md), [security](round1-security.md), [SRE](round1-sre.md), [architect](round1-architect.md). All four said go, with conditions.
**Output:** the revised [ADR-0004](../../adr/0004-checkable-architecture.md) (draft v2). Written by a resolver session that wrote neither the draft nor a report.

## Summary

| | Accepted | Owner decision | Rejected | Total |
|---|---|---|---|---|
| Blocking | 13 | 1 | 0 | 14 |
| Should fix | 33 | 3 | 0 | 36 |
| Nice to have | 10 | 0 | 0 | 10 |
| **Total** | **56** | **4** | **0** | **60** |

No finding is rejected outright. Three are accepted only in part (SRE-05, SEC-07, SEC-12), and each row says what was declined and why. DEV-03 is met by a third route, not either of the two it offered.

**What changed most:**
- **Cut:** the weekly platform workflow and its issue; the runtime version file; the incident line in release tags and the new Release input; unit cost; sending examples to the running app; a separate parts guard; measures on the two stacks that record no release. About a dozen findings are answered by these cuts instead of by added machinery.
- **Added:** rule 1 (how a guard arrives, what protects it, docs-only changes, retired keys); the dependency guards extended to the analyzer's lockfile; a rule that whatever the analyzer didn't read fails.
- **Rules:** still fourteen. The overview (draft rule 4) merged into the layers rule (now 6), and rule 1 is new. Draft rules 1, 2 and 3 are now 2, 3 and 4. Rule 5 and rules 7 to 14 keep their numbers.

**Checked by the resolver, against the code:**
- Neither dependency script, nor the SBOM script, looks for a Python lockfile under `tools/` (`dependencies.mjs` `packagesHere`, `dependencies.py` `tools_here`, `sbom.mjs:156`).
- `tools/` is a control path only in cloudflare-supabase's `adapter.json`.
- The workflow guard reads every file in the workflows folder, with no key.
- `check-scope.sh` calls everything under `docs/` a docs change, and Check then runs two test files.
- An opt-in key the record's guard doesn't know is a failure (`optInProblems`).
- The version is inline in every synced workflow; no stack ships `.node-version`; two documents claim it exists.
- The CI adapter's own page says not to add schedules to the host.
- The Smoke workflow, started by hand, checks out `production`.
- A prototype of the raw-text reader found every planted case in DEV-03, and gave no false alarm on the three shipped files (`core.js` for forbidden names and imports; `bot.mjs` and `guard.mjs` for imports).

**Not checked here:** the host's documentation on tokens, plans and the 60-day stop (taken from the security and SRE reports, which cite it), and the analyzer's behaviour (taken from the reviewers' runs).

"**Criterion:**" marks a case or fixture for REQ-009, REQ-010 or REQ-011, which are written next. Rule and section numbers are draft v2's.

## Developer

| Finding | Severity | Outcome | What changed, or the evidence |
|---|---|---|---|
| DEV-01 | Blocking | Accepted | Rule 9, §4: the two dependency guards and the SBOM are extended to a hashed Python lockfile under `tools/`, on all three stacks; `staticAnalysis` needs `dependencyGuard`. **Criterion:** per stack, each of these in `tools/sast/requirements.txt` fails and is named: an unhashed entry, a range, a second or foreign index line, a URL, and a pin under 14 days (stubbed index answer). An unreadable publish time fails. A good lockfile passes and appears in the SBOM |
| DEV-02 | Blocking | Accepted | Rule 12: the version file is cut, so nothing new is asked of a project's own workflows. D3 lists it. **Criterion:** `guard:upgrade`'s fixture gains a project-owned workflow with an inline version, and passes with no edit |
| DEV-03 | Blocking | Accepted | Rule 6: the reader no longer strips strings, which was the cause. It reads raw text and reports too much instead of too little. A tokenizer or a parser (the two routes offered) would be more to maintain, and a tokenizer can still misread. **Criterion:** the shipped `core.js` passes; with one use of `document` it fails and names the line; an import after `/["]/`, a forbidden name inside `${}`, and a file with an unterminated string are each caught; only lines that are wholly a `//` comment are skipped |
| DEV-04 | Blocking | Accepted | Rule 1: a guard that reads a page under `docs/` runs on a docs-only change, `guard:openapi` too. **Criterion:** a workflow test that, for each such guard, its file is in the docs-only step or its path gives "full"; a change to `docs/api/openapi.json` alone, with a false example, fails |
| DEV-05 | Blocking | Accepted | Rule 11: there's no new workflow, so the docs test isn't affected and nothing starts running in an upgraded project. **Criterion:** without `platformDrift` the step makes no call and says it's off |
| DEV-06 | Should fix | Accepted | Rule 6 defines source as every code file git tracks, except tests and playbook-synced files; any other exclusion needs a reason; zero files fails. **Criterion:** the extensions per stack (`supabase/functions` TypeScript and `scripts/build.mjs` included); URL-style imports count as outside packages |
| DEV-07 | Should fix | Accepted | Rule 9: whatever it didn't read fails, suppressions are handled by the guard, and the blind spots are stated. **Criterion:** see SEC-04 |
| DEV-08 | Should fix | Accepted | Rule 9: samples run in this repository's check, not in projects. **Criterion:** the step uses its own virtual environment; a Node stack's job has a Python, pinned, on its runner; `guard:workflows` requires the step to run unconditionally, except on a docs-only change |
| DEV-09 | Should fix | Accepted | Rule 1. Merged with ARCH-03 |
| DEV-10 | Should fix | Accepted | Rule 5: rows for platforms and runtimes, seeded per stack; an empty table fails with the key on. Same as ARCH-13 |
| DEV-11 | Should fix | Accepted | Rule 7: "wherever the document describes one"; a response with no body needs none; agent-bot registers none ("no public endpoint"). **Criterion:** a `204` passes; a query parameter's example is checked if present, and isn't required |
| DEV-12 | Should fix | Accepted | Rules 12 and 13: the incident line and the Release input are cut, so where the notes live no longer matters. Only full runs count. **Criterion:** an untagged release: the script prints that production moved with no tag since the last one |
| DEV-13 | Should fix | Accepted | Rules 6 and 9 state the blind spots, §9 the false alarms. **Criterion:** Python's `importlib.import_module` and `__import__` with a target that isn't a literal fail; a property (`row.document`) or a method called `fetch` doesn't match; `globalThis` is a forbidden name |
| DEV-14 | Should fix | Accepted | `guard:parts` merged into `guard:layers` (rule 6); costs cut from the settings file (rule 13); measures ship only where there's a Release workflow (rule 13, D3) |
| DEV-15 | Nice to have | Accepted | Rule 4: Deprecated keeps the same trace. See ARCH-16 |
| DEV-16 | Nice to have | Accepted | Answered by cutting the version file (rule 12). Its two unsourced notes: the public log is SEC-02, the free plan is SEC-06 |

## Security

| Finding | Severity | Outcome | What changed, or the evidence |
|---|---|---|---|
| SEC-01 | Blocking | Accepted | Rule 9 and §4, as DEV-01, plus: prebuilt packages only; the real count (66 other packages); and who raises the pin (the playbook, in a patch release; a project that can't wait turns the key off under an expiring exception). **Criterion:** `guard:workflows` fails a pip install without both `--require-hashes` and `--only-binary :all:`; the pin shipped is at least 14 days old |
| SEC-02 | Blocking | Accepted | Rule 11, §4, §5: in a public repository, or when that can't be read, the output says only "settings differ". `byHand` never holds a value or a person's name, whatever the visibility, so a repository that goes public leaks nothing. Costs are cut. The ruleset section stays, since the host already shows rulesets publicly. **Criterion:** the report's own fixture, run as public, unknown and private; the guard fails an entry with any field beyond the four, or a person's handle |
| SEC-03 | Should fix | Accepted | Rule 1: every guard's script, settings, rules and lockfile are control files on every stack. The version file is cut, so the runtime stays in a control file (rule 12). **Criterion:** per stack, a change to each file is named in the summary |
| SEC-04 | Should fix | Accepted | Rule 9. **Criterion:** each row of the report's table is a hostile fixture that fails: code after a syntax error, a file in an ignored folder, one over the size limit, an ignore file, a suppression with no reason. The guard's list comes from git, and is the one rule 6 uses. Metrics and version check are both off, proved by a scan behind a proxy that fails it on any connection |
| SEC-05 | Should fix | Accepted | Rule 13: the input and the tag line are both cut, so neither can be injected or forged. **Handed on:** `guard:workflows` missing an input used in a shell line is a gap on `main` today. It belongs in the risk register, and fits ADR-0002's `workflowHardening` better than this ADR |
| SEC-06 | Should fix | Accepted | Rule 11: `byHand` names the host's workflow permissions, environments and collaborators; a plan with no rulesets has its own state. **Criterion:** a missing bypass field prints "not visible"; a refused call and an empty list each fail; the seed holds each named setting: default workflow permissions, whether workflows may approve pull requests, environment branch limits, collaborators, each ruleset's bypass list, private reporting |
| SEC-07 | Should fix | Accepted | Rule 11, in part. There's no schedule to stop and no issue to close. The comparison runs with the pull request's own files, whose script and settings are control files. **Declined:** recording the last comparison and warning after 14 days. The required job can't pass without the comparison. A host that has stopped Health on a quiet public repository is an existing gap, left to ADR-0003. If the owner picks D1 (b), this finding comes back as a criterion |
| SEC-08 | Should fix | Accepted | Rule 8. **Criterion:** the standard also states: secrets of 24 to 64 random bytes; a replay ID kept for at least twice the time tolerance and the sender's whole retry period; a retry signed afresh; the check made on the address actually connected to. Hostile cases listed: a future timestamp, a replayed ID, an altered body, an oversized body, a revoked secret |
| SEC-09 | Should fix | Accepted | Rule 7, D3: sending examples to the running app is cut, so no handler runs. **Criterion:** if it's ever built, only through a test factory with stand-ins and blocked connections. The guidance says examples hold no real personal data |
| SEC-10 | Should fix | Owner decision (D3) | The scan stays out. The smoke test checks baseline rule 12b's headers instead (rule 10), and the trigger is now "its own public server **or** sign-in, or payments". **Criterion:** a fixture response missing each header fails. The smoke script is a seed file, so an existing project gets the lines from the changelog |
| SEC-11 | Nice to have | Accepted | Rule 9: last step, no saved token. **Criterion:** `guard:workflows` fails a synced Check job whose checkout keeps its credentials. The gap is on `main` today, so it goes in the risk register too |
| SEC-12 | Nice to have | Accepted | In part. "Private reporting is on" is a `byHand` entry (SEC-06). **Declined:** failing on a placeholder contact, because a fresh scaffold must pass its own check. **Criterion:** the seeded page is filled in from the scaffold's values and has no placeholder |
| SEC-13 | Nice to have | Accepted | Rule 6 says it isn't a security boundary. **Criterion:** the forbidden list adds `globalThis`, `self`, `XMLHttpRequest`, `navigator`, `eval` and `Function`; hostile fixtures as in DEV-03 |

## SRE

| Finding | Severity | Outcome | What changed, or the evidence |
|---|---|---|---|
| SRE-01 | Blocking | Owner decision (D1) | Rule 11: recommended (a) removes the schedule, so nothing can stop unseen: the comparison is a step of the required job, and Health compares too. D1 (b) keeps the weekly job, and states that it needs a second check. If the owner picks (b), this finding's condition becomes a criterion as written. **Criterion under (a):** `guard:workflows` fails a synced Check without the unconditional step; a difference, a missing ruleset, a refused call and a timeout each fail |
| SRE-02 | Blocking | Accepted | Rule 13 is rewritten. An incident is an issue the owner labels; recovery ends at its final close, so an undo without a release counts; a release with no new commit is a rollback; the naming of incidents in tags is gone; the script ships only where releases are recorded. Recovery doesn't also end at "the first release that names it", because nothing names one now. **Criterion:** one hand-computed fixture for each row of the report's table that still applies: undone without a release, undone now and fixed later, a rollback, two incidents under one release (failed once), closed then reopened, still open, an unlabelled Health issue, an untrusted tag, a refused call. Rework's limit (§9) prints beside the figure |
| SRE-03 | Blocking | Accepted | Merged with DEV-01 and SEC-01. With `staticAnalysis` on and `dependencyGuard` off, the guard fails and says so |
| SRE-04 | Should fix | Accepted | Rule 9 (version check off, docs-only skipped), §6 (cache, one retry, the outage path). **Criterion:** `guard:workflows` checks the flags, and that the step limits leave room for the tests inside the job's limit on every stack; cached packages are still checked against their hashes; the CI page has the outage steps |
| SRE-05 | Should fix | Accepted | In part. Rules 4 and 5: **status-report** lists passed dates. Rule 11: an old `byHand` entry now fails in Health and at Release (ADR-0001 rule 12), and **status-report** lists it on every stack. **Declined:** failing it on the two stacks without either, because rule 12 says a dated guard only warns there, and a lapsed hand check shouldn't stop every pull request. **Criterion:** a future or malformed date fails everywhere |
| SRE-06 | Should fix | Accepted | Answered by cutting the version file (rule 12, D3) |
| SRE-07 | Should fix | Accepted | Rule 12. **Criterion:** 5 draft, 2 docs-only, 1 cancelled and 3 full runs give the median of the 3, with the count |
| SRE-08 | Should fix | Accepted | Rule 11: a plan with no rulesets is an expiring exception and a risk-register row, reported as neither a match nor a failure while it's live. The issue noise is gone with the issue |
| SRE-09 | Should fix | Accepted | §6 "Rolling back". **Criterion:** `guard:upgrade` upgrades, opts in to all five, reverts by the written steps, and the check passes |
| SRE-10 | Should fix | Accepted | Rule 9. Merged with SEC-04: one source list for both guards |
| SRE-11 | Nice to have | Accepted | Costs are cut (rule 13, D3) |
| SRE-12 | Nice to have | Accepted | Rule 13: it only reads, and "couldn't read" is its own outcome. **Criterion:** it names the permissions it needs (contents, issues, actions: read), and a shallow clone or one with no tags fetched prints "couldn't read" |

Its note on ADR-0003 is answered in §2.1 and rule 13: nothing here depends on it.

## Architect

| Finding | Severity | Outcome | What changed, or the evidence |
|---|---|---|---|
| ARCH-01 | Blocking | Accepted | Rule 4: the statuses rewrite existing lines, with no line added; §12's ARCH-03 row covers it. **Criterion:** the build pull request shows Level 1 before and after for each skill that loads the file; `guard:budgets` passes |
| ARCH-02 | Blocking | Accepted | Merged with DEV-02 |
| ARCH-03 | Blocking | Accepted | Rule 1: control files on every stack, and a path new to the list only warns until its guard's key is on. **Criterion:** the list per stack (`config/architecture.json`, `config/platform.json`, `tools/sast/`, each new guard script); a path with no key of its own warns until the next major release; `guard:upgrade` from the last release passes with the code-owners file untouched; with the key on and no line, the guard fails and names the path |
| ARCH-04 | Blocking | Accepted | Merged with DEV-01 |
| ARCH-05 | Should fix | Accepted | Rule 6: one file owns the parts, and the overview must name each layer. The Folder column and `guard:parts` are gone |
| ARCH-06 | Should fix | Accepted | Rules 1, 5 and 7: `architectureDocs` becomes `techStack`; `contractExamples` needs `openApi` |
| ARCH-07 | Should fix | Accepted | Cut with unit cost (rule 13, D3) |
| ARCH-08 | Should fix | Accepted | Rule 11: each stack ships its expected values, the setup steps point to the file, and "Protect production" is named there and in §1. **Criterion:** agent-bot's and python-service's files carry their own rule on who tags |
| ARCH-09 | Should fix | Accepted | Rule 13: the standard holds the definitions, replaced line for line; its "Rework" becomes "Work sent back" |
| ARCH-10 | Should fix | Owner decision (D5) | "Amends" added to the header; D5 says so. The amendment covers ADR and technology dates only: `byHand` dates now follow rule 12 as it stands |
| ARCH-11 | Should fix | Accepted | Merged with DEV-04 |
| ARCH-12 | Should fix | Accepted | Rule 1 and §9: a retired key stays accepted until the next major release |
| ARCH-13 | Should fix | Accepted | Merged with DEV-10 |
| ARCH-14 | Should fix | Accepted | Rule 13: only trusted tags, on the one stack that has them. **Criterion:** ignored tags are printed with the reason |
| ARCH-15 | Should fix | Owner decision (D3) | All its merges and cuts are taken. D3 lets the owner put any back |
| ARCH-16 | Should fix | Accepted | Rule 4: only a built ADR can become Deprecated, and it's held to the same trace. **Criterion:** a Deprecated ADR with an unmet requirement, and one never built, each fail |
| ARCH-17 | Nice to have | Accepted | Rule 14: the date comes from the release's tag |
| ARCH-18 | Nice to have | Accepted | Rule 9: the local check says it didn't run. **Criterion:** `core/validation.md` names the CI-only steps as the exception, by replacing words |
| ARCH-19 | Nice to have | Accepted | §10, phase 4: if this ships in a major release, the five keys stay off in it and turn on at the next |

Its two unsourced worries: the hosting build reading a version file is answered by the cut; plans without rulesets are SRE-08.

## Wrong claims

The four reports' section E lists 19 wrong claims, several of them shared. Each is gone from draft v2 or corrected: the analyzer's lockfile (§4), "no edit by hand" (rules 1 and 12), the reader (rule 6), "every pull request" (rule 1), the public log (rule 11), "sends nothing out" (rule 9), the control files (rule 1), the version file and the tag notes (cut), Health and Release warnings (rule 4), the registry (§6), rolling back (§6), and the budget row (§12).

## For whoever acts on this next

- **Two gaps exist on `main` whatever happens to this ADR** (SEC-05, SEC-11): an input in a shell line passes the workflow guard, and Check's checkout keeps its token. Both belong in the risk register, and could be built with ADR-0002.
- Rule 11's design differs from the one the reviewers saw (a check step, not a weekly job). The SRE and security reviewers should look at it as new.
