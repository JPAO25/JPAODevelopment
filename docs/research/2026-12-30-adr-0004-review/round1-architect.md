# Architecture review: ADR-0004, checkable architecture (detached at `c521d02`, round 1, blind)

## Verdict: go, with conditions

The shape is right: small guards over declared files, one pinned tool, read-only drift detection, and nothing that can change a platform. All eleven practices have a rule. Four gaps block it as written. Two break the promise that an upgrade needs no edit by hand (rule 12, and the control files behind rules 6, 9 and 11). One is a security mitigation that doesn't exist in any stack (the analyzer's lockfile). One is ADR-0001's carried budget finding, which rule 3 reopens. Each needs a few sentences in the ADR and a test, not a redesign. Below those, several facts have two owners, and three parts can be merged or cut.

**ADR-0001's ARCH-03 (carried, blocking): not answered yet.** Rules 1 and 2 fit; rule 3 doesn't. See ARCH-01.

Measured with the formula in `scripts/validate.py` (2d): `core/principles.md` plus each `core/` file in `context`.

| Skill, Level 1 of 300 | `c521d02` | PR 70 (`66d8161`) | Loads `decisions-and-reviews.md` |
|---|---|---|---|
| independent-review | 300 | 300 | yes |
| adr-review | 296 | 296 | yes |
| validate-acceptance | 287 | 287 | yes |
| status-report | 257 | 257 | no |
| plan-implementation | 256 | 256 | yes |
| consistency-sweep | 249 | 250 | no |
| decompose-requirements | 221 | 221 | no |

`index.json` is 101 of 150. The largest Level 2 is project-playbook, 178 of 200. The ADR's own figures (300, 296, 287, 221) are correct.

## A. Blocking issues

1. **ARCH-01: Rule 3 puts independent-review over its budget (§2 rule 3; §12, the ARCH-03 row).** §12 says only rules 1 and 2 touch budgeted skills. Rule 3 adds two statuses, and statuses are defined in `core/process/decisions-and-reviews.md:35-42`, which independent-review loads at 300 of 300. In a scratch copy of PR 70's branch I added one table row each for Rejected and Deprecated. `validate.py` failed: `skills/independent-review: Level 1 is 302 lines (principles + context), over the budget of 300`.
   **Condition:** rule 3 says where its text goes with no net new lines in that file (for example, both statuses defined in the existing sentence at line 35), or in a new standard that only the ADR-writing skill loads. §12's ARCH-03 row covers rule 3 as well. **Test:** `guard:budgets` passes on the pull request that builds rule 3, and that pull request shows Level 1 before and after for the five skills that load the file.

2. **ARCH-02: Rule 12 breaks upgraded projects and has no opt-in (§2 rule 12, §9).** "No version is written inline" is enforced by `guard:workflows`. That guard has no key, is never `null`, and runs directly in the required job (`ci.yml`, "Playbook guards no check script can drop"). It reads every file in `.github/workflows/`, not only synced ones (`tests/workflows.test.mjs:13-14`). A project with its own workflow containing `node-version: "22"`, the form all our templates use today, would fail on the upgrade until someone edits it. That contradicts §1 ("no edit by hand") and ADR-0001 rule 3. §9's opt-out ("its own version file") doesn't help, because the failure is in the workflow.
   **Condition:** the assertion covers only workflows `.playbook.json` records as `sync`, and warns for the rest (the docs guard already does this for the CI page), or it waits for a key. **Test:** `guard:upgrade`'s fixture gains a project-owned workflow with an inline version; the upgrade passes with no edit. A synced workflow with an inline version fails.

3. **ARCH-03: The files that hold the new guards' rules are either unprotected or break the upgrade (§2 rules 6, 9, 11; §4 row 1).** §4 relies on control files, but names only the two `config/` files. The analyzer's rules in `tools/sast/` decide what rule 9 catches. `tools/` is a control path only in cloudflare-supabase; agent-bot and python-service don't list it (each `adapter.json`, `controlFiles`). There an agent could delete a rule with no owner review. Simply adding the path breaks upgrades, because CODEOWNERS is a seed file and `guard:control-files` fails on any listed file that exists without its own line. I reproduced it: I scaffolded agent-bot, added a synced `tools/sast/` and listed it as a control file, then ran `--apply`. Result: `not ok 3 - guard:control-files … 'tools/sast/'`. The same applies to any new synced script that holds a guard's logic, on every stack.
   **Condition:** the ADR lists each new control file per stack, including the analyzer's rules and lockfile and each new guard script. It also decides how a new path reaches an adopted project: `guard:control-files` only warns for a path until the opt-in key it belongs to is on. **Test:** `guard:upgrade` from v3.0.0 passes on all three stacks with CODEOWNERS untouched. With the key on and no CODEOWNERS line, the guard fails and names the path.

4. **ARCH-04: The mitigation for a compromised analyzer doesn't exist (§4 row 2, §2 rule 9).** §4 says `guard:dependencies` and `guard:dependency-age` cover the hashed lockfile. The analyzer comes from the Python registry, and neither stack family reads such a lockfile under `tools/`:
   - Node: `packagesHere()` lists only `tools/<name>/` folders holding a `package.json`, and the registry is fixed to npm (`dependencies.mjs`). With `tools/sast/requirements.txt` in place it returned `["(root)", "tools/api-docs/"]`, and the guard's tests passed 8 of 8.
   - Python: `tools_here()` has the same `package.json` condition (`dependencies.py:173-180`), and only the root `requirements.txt` is read (line 192).

   So a one-day-old or unhashed analyzer package would pass on all three stacks, inside the required job.
   **Condition:** rule 9 says both dependency scripts learn to read hashed Python lockfiles in `tools/`, including the publish time from the Python index, or the ADR drops the claim and states another control. **Test:** in every stack, a `tools/sast/` lock with a missing hash fails `guard:dependencies`; one with a pin younger than 14 days fails `guard:dependency-age`; an unreadable publish time fails.

## B. Should fix

5. **ARCH-05: Layers and the parts table declare the same thing twice, and the parts guard proves nothing on our stacks (§2 rules 4, 6).** Both list the code's parts with their paths; nothing compares them, so they can disagree on names and boundaries. A folder check is also too coarse. Every stack keeps its source in one folder (`src/`, or `src/service/`), so one row passes whatever is added, and agent-bot's real table names files, not folders (`overview.md`, "Where"). **Fix:** `config/architecture.json` owns the parts, since rule 6 already requires every source file to be in exactly one. The check then only asks that the overview names each layer. Drop the Folder column and `guard:parts` as a separate comparison. The file also needs its source **roots** declared: "every source file" is undefined for `worker/` and `supabase/functions/*.ts`, which cloudflare-supabase's layout includes (`tech-stack.md`, "Repo layout").

6. **ARCH-06: `architectureDocs` is the wrong grain (§2, §9).** One key turns on two unrelated checks: the overview (rule 4) and the tech-stack table (rule 5). An exception for one switches off both, and a project must fill in both before it gets either. With ARCH-05, the overview check moves under `layers`, and this key becomes the tech-stack one. Also say that `contractExamples` needs `openApi`: examples checked in a document that isn't matched to the code prove little. `layers`, `staticAnalysis` and `platformDrift` are the right grain.

7. **ARCH-07: Costs don't belong in `config/platform.json` (§2 rules 11, 13).** It mixes expected security settings with monthly bills. The file is a control file, so a changed bill needs a code-owner review. A project that never opts into `platformDrift` has no reason to hold the file, yet needs it for unit cost. **Fix:** cut unit cost from this release (ARCH-15), or give it its own small file that isn't a control file.

8. **ARCH-08: The rulesets get a second owner (§2 rule 11).** The expected settings are already written in each stack's `skills/new-project.md` (cloudflare-supabase, Day 1 steps 3 and 4, and Day 2 step 1). After this ADR they're also in `config/platform.json`, and nothing keeps them equal. **Fix:** ship the file with each stack's expected values and have the new-project steps point to it. §1 and the plan should also name **"Protect production"**. Trust in every `v*` tag rests on it (REQ-001 AC-26), and the ADR never mentions it. The values differ by stack: PR 70 lets the owner's role, not the bot, bypass the tag ruleset on agent-bot.

9. **ARCH-09: The measures get a second set of definitions (§2 rule 13).** `core/process/scaling-and-measurement.md:40-44` defines lead time as "first commit to production" and time to restore as "incident start to recovery". Rule 13 uses the median commit, and the issue's opening. It also brings in DORA's rework rate beside the standard's different "Rework". §1 notices the clash but no rule changes the standard, which **status-report** loads. **Fix:** rule 13 says the standard holds the definitions, replaced line for line, and the script and ADR cite them. Keep "work sent back" under a different name.

10. **ARCH-10: Rule 3 changes ADR-0001 rule 12 without saying so (§2 rule 3, D5).** Rule 12 is accepted: a new dated guard fails in Health and at Release after its date. REQ-004 P-3 says a passed review date follows it. D5 (a) is the better answer, but it's an exception to an accepted rule. **Fix:** add an "Amends: ADR-0001 rule 12" line to the header and a dated row to ADR-0001's §15 on acceptance. Apply it to rule 5's dates and rule 11's `byHand` dates too, which also only warn.

11. **ARCH-11: A docs-only pull request skips the guards that read docs (§2 rule 7).** `openapi.json`, the overview and the tech-stack page are all under `docs/`. `scripts/check-scope.sh` calls such a change `docs`, and Check then runs only `docs.test.mjs` and `playbook.test.mjs`. I committed a change to `docs/api/openapi.json` alone in a scaffold, and the script printed `docs`. A false example would merge green. `guard:openapi` has the same gap today. **Fix:** say that these guards run on a docs-only change, and test it with a change to that one file.

12. **ARCH-12: "Removing the guard" isn't the whole exit cost (§9).** An opt-in key the record doesn't know is a failure: with `layers` set and not in the list, `optInProblems` returns `optIns: unknown key "layers"`. If the playbook retires a guard and its key, every project that opted in fails on upgrade, and the ratchet blocks removing the key without an exception. **Fix:** §9 says a retired key stays accepted and ignored until the next major release.

13. **ARCH-13: The tech-stack ring has nothing to rate (§2 rule 5).** The project's table lists packages it depends on directly (`docs/architecture/tech-stack.md`), and ships with no rows. The technologies worth a ring (hosting, database, runtime) are in the adapter's own `tech-stack.md`, which isn't copied to projects. So `guard:tech-stack` passes on an empty table in every new scaffold. **Fix:** say the table gains a row for each platform and runtime, seeded per stack, and that an empty table fails once the key is on.

14. **ARCH-14: Measures assume release tags that two stacks don't have in the same form (§2 rule 13).** ADR-0001 (§2) trusts a `v*` tag only when it's on `production`. agent-bot and python-service have no `production` branch or Release workflow. **Fix:** say which tags count on each stack, and print the ones ignored, with the reason.

15. **ARCH-15: What to cut or merge for one maintainer.** The ADR adds seven project guards (`layers`, `parts`, `tech-stack`, `contract-examples`, `static-analysis`, `platform-drift`, `measures`), and most need a Node and a Python version.
    - **Merge** `guard:parts` into `guard:layers` (ARCH-05).
    - **Cut** unit cost: it's hand-typed data in a script whose purpose is to end hand-typed numbers. The standard already covers it.
    - **Defer** the in-process replay in rule 7: python-service's own tests already call the app. Checking examples against their schemas gives most of the value on every stack.
    - **Keep** rules 6, 9 and 11. They catch things nobody checks today.

16. **ARCH-16: Deprecated opens a way out of the trace (§2 rule 3).** `guard:adr-trace` would hold neither new status to coverage. That's right for Rejected. A Deprecated ADR is "still in force where used", so moving an Accepted ADR with unmet criteria to Deprecated would silence the guard. **Fix:** Deprecated keeps the coverage it had, and its review date still warns.

## C. Nice to have

17. **ARCH-17:** Rule 14's "more than 90 days behind" needs a release date. `CHANGELOG.md` headings carry none (`## v3.0.0`); only the tags do. Say where status-report reads it. PR 70 already makes that skill compare versions, so extend that sentence.
18. **ARCH-18:** Rule 9 runs in CI but not in the local check. `core/validation.md:34` says CI runs exactly the one command. `guard:dependency-age` is a precedent, but the standard should name the exception, and the check should print that the scan didn't run locally.
19. **ARCH-19:** §10 should say what happens if the release carrying this is a major one. `playbook-versions.md` turns every opt-in on at the next major release, and `layers` or `platformDrift` can't pass without files the project must write.

**Worries with no source read here, not findings:** the hosting platform's build may also read `.node-version`, so syncing it could change the production build's runtime; some code-host plans may not offer rulesets on private repositories, which would leave the drift issue permanently open. Check both before building.

## D. What's good and should stay

- "Couldn't read" is never "matches", and the hidden bypass list is stated as a limit.
- No token that can change a platform, and infrastructure as code left to a project's own ADR (D1).
- Quality scenarios as ordinary criteria. **validate-acceptance** reads "its criteria" without naming ID prefixes (`SKILL.md`, step 1), so the no-new-text claim holds.
- Every source file in exactly one layer, and an unreadable import fails.
- The example checker fails on schema words it doesn't know.
- D3 (a), D4 (a) and durations that never fail a check.

**Coverage.** All eleven practices are answered: BP-02 (rule 1), BP-03 (2), BP-04 (3), BP-05 (4), BP-06 (5), BP-15 (6), BP-16 (7, 8), BP-17 (9, 10, D3), BP-27 (11), BP-12 (12), BP-34 (13, 14). BP-12's fast-tier duration is declined with a reason.

| Carried finding | Answered? |
|---|---|
| ARCH-03 (blocking) | **No**, until ARCH-01 above is met |
| ARCH-07 | Yes: every rule names a guard ID or `review` |
| ARCH-09 | By the rules, yes. REQ-009 to REQ-011 don't exist yet, so round 2 should check the criteria |
| ARCH-10, ARCH-11, DEV-13 | Yes |
| ARCH-12 | Partly: see ARCH-12 above |

**Who breaks when the schemas and synced files change:** `project.schema.json`'s `optIns` is closed, so its keys, both playbook-guards scripts and each `adapter.json` change together (`validate.py` 2b'' enforces it). Projects are affected through `guard:workflows` (ARCH-02) and CODEOWNERS (ARCH-03). `jpao` isn't affected by the new keys.

## E. Claims in the ADR that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| No budgeted skill at its limit is affected (§12) | Rule 3's statuses land in a file independent-review loads at 300 of 300 | Scratch run: 302 |
| "An upgrade needs no edit by hand" (§1), with rule 12 as written | `guard:workflows` has no key and reads project-owned workflows | `workflows.test.mjs:13-14`; `ci.yml` |
| The analyzer's lockfile is covered by `guard:dependencies` and `guard:dependency-age` (§4) | Tool lockfiles are read only from npm | `dependencies.mjs`, `packagesHere`; `dependencies.py:173-180` |
| The guards' own rules are control files (§4) | Only the two `config/` files are named; `tools/` isn't a control path on two stacks | `adapter.json`, `controlFiles` |

**Where the checks ran:** this session. Simulations were in scratch copies outside the checkout; `validate.py` passes on the checkout itself. I didn't run the full selftest, or anything against a real code host.
