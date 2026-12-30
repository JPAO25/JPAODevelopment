# SRE review: ADR-0004, checkable architecture (draft v2, commit `9ff176b`), round 2

## Verdict: go

All 12 round-1 findings are closed, SRE-01 on the condition that the owner picks D1 (a). Moving the platform comparison from a weekly job into the required check is the better design: it can't stop unseen on a project that's being worked on. Nothing new blocks. Three "should fix" findings on rule 11 each need a few words in the ADR. The most important: in Health, a settings difference would share one issue with a site outage, so the outage opens no issue of its own (SRE-R2-01).

I read only my own round-1 report and the resolution. `CF` = `adapters/stack/cloudflare-supabase/templates`.

## Round-1 findings

| ID | State | Evidence in draft v2 |
|---|---|---|
| SRE-01 | Closed, under D1 (a) | Rule 11: no schedule left to stop. The remaining gap, a quiet project with no Health, is stated in §9 and D1. If the owner picks (b), the resolution makes my condition a criterion as written; it must then hold |
| SRE-02 | Closed | Rule 13: owner-labelled incidents, final close, rollback = no new commit, "couldn't read" separate, one stack only. The dropped "first release that names it" is right, because nothing names one now. Fixtures are in the resolution. One new interaction: SRE-R2-01 |
| SRE-03 | Closed | Rule 9 extends the guards on all three stacks and needs `dependencyGuard`; the resolution's DEV-01 row has my bad file as a fixture, per stack |
| SRE-04 | Closed | Rule 9 (version check off), rule 1 and SRE-04's row (docs-only skipped), §6 (cache, one retry, off switch in the same pull request, limits that fit) |
| SRE-05 | Closed | Rules 4 and 11: **status-report** lists passed dates; an old `byHand` entry fails in Health and at Release. I accept the part declined: ADR-0001 rule 12 says a stack with neither only warns |
| SRE-06 | Closed | The version file is cut (rule 12, D3) |
| SRE-07 | Closed | Rule 12 excludes drafts, docs-only and cancelled runs; the criterion has my fixture |
| SRE-08 | Closed | Rule 11: a plan without rulesets is an expiring exception and a risk. The weekly issue is gone; Health's own noise is SRE-R2-01 |
| SRE-09 | Closed | §6 "Rolling back", run by `guard:upgrade` |
| SRE-10 | Closed | Rule 9: the guard makes its own list of files; anything unread fails |
| SRE-11 | Closed | Costs are cut (D3) |
| SRE-12 | Closed | Rule 13 "couldn't read"; the permissions and the shallow clone are in the criterion |

## A. Blocking issues

None.

## B. Should fix

1. **SRE-R2-01: in Health, a settings difference hides a site outage (rule 11; it also skews rule 13).** Health keeps **one** open issue for every fault, and comments on it at each failing run (`CF/github/workflows/health.yml:79-87`). I ran that step's own script with a stub `gh`:

   | Hour | State | What the step did |
   |---|---|---|
   | 0 | Settings differ | Created issue 7, "health check failed" |
   | 1 | Same | Commented |
   | 2 | **Site down**, settings differ | **Commented on 7. No new issue** |
   | 3 | Site back, settings differ | Commented. 7 stays open |
   | 4 | All well | Closed 7 |

   - An outage looks like the third hourly comment about a setting. A deliberate ruleset change does this until its pull request merges, and an overdue `byHand` entry until someone does the check: up to 24 comments a day.
   - If the owner labels issue 7 `incident`, recovery time runs from the settings difference to its fix, and the wrong release may be blamed. That's a confident wrong figure.
   - A late restore drill has this fault today. Rule 11 adds two commoner, longer-lasting causes.

   *Fix:* replace "There's no new workflow, schedule or issue" with "no new workflow or schedule; in Health, settings (`byHand` included) have their own issue, commented on only when the difference changes". *Test:* the five hours above give two issues; the outage's opens at hour 2 and closes at hour 3.
   *Or cut:* leave settings out of Health, and accept on all three stacks the gap §9 already accepts on two. Simpler, but a quiet live site then learns late that "Protect production" is gone. I prefer the fix.

2. **SRE-R2-02: a host outage or a settings difference must not hide the test results, or stop `main` from publishing (rule 11, rule 9's place).**
   - **Order.** Rule 9 puts the analyzer last; rule 11 gives the comparison no place. The check's steps run only while the earlier ones passed (`CF/github/workflows/ci.yml:57-89`: no `always()` or `!cancelled()`). Placed before `npm run check`, one changed ruleset means no open pull request is tested. Placed between the tests and the analyzer, it means none is scanned.
   - **`main`.** The required job also runs on pushes to `main`, and `publish` has `needs: check` (`ci.yml:91-93`). A difference or a failed read there turns `main` red and skips the rebuild, for something the push didn't cause. Rule 11's title and diagram say "each pull request"; its text says "a step of the required job"; SRE-01's criterion says "unconditional".
   - **Blips.** §6 gives the registry one retry and the code host none, while "couldn't read" fails. The job's existing call to that host allows for failure (`ci.yml:47-56`: any doubt runs the tests).

   Failing on "couldn't read" is still right: a real outage of the host mostly stops merging anyway, and the key with an expiring exception is the way out.
   *Fix, in rule 11:* "It runs on pull requests only, after the tests, and its failure doesn't skip the analyzer. It has a short time limit and retries once." *Test:* `guard:workflows` fails a comparison placed before the tests or run on a push; a stub that fails once then answers passes; one that always fails is named "couldn't read", and the analyzer still runs.

3. **SRE-R2-03: a deliberate ruleset change costs more than §9 says (rule 11).** §9: pull requests are red "until `config/platform.json` says the same".
   - The pull request that edits the file is itself red until the ruleset has changed, so there's only one order: change the setting, then merge the file.
   - Each other open pull request then needs a run on a merge with the new `main`, since the job checks out that merge (`ci.yml:40-41,57-60`). Updating a branch adds a commit, and "Protect main" "dismisses stale approvals when new commits are pushed" (`adapters/stack/cloudflare-supabase/skills/new-project.md:53`), so the owner approves again.
   - On agent-bot a rollback is a pull request (`adapters/stack/agent-bot/skills/release.md`, step 2), so it's red too. On cloudflare-supabase it isn't: Release doesn't read Check.

   It's a fair price for a rare change; it only needs saying. *Fix:* in §9, "Change the setting, merge the file, then update the other open branches; a rollback that can't wait carries the same edit." The failure message says the same. *Test:* the message for a difference names the file and the order, with no setting's detail in a public repository.

## C. Nice to have: criteria for the requirement files

- **SRE-R2-04 (criterion): Health's time limits.** Its steps already use 4 + 3 + 2 of the job's 10 minutes (`health.yml:25,42,57,69`). A comparison step needs its own report and "timed out" line, a place in the issue step's test for success, and a job limit that still leaves room. `healthProblems` in `workflows.test.mjs:195` should check it.
- **SRE-R2-05 (criterion): what counts as a difference.** Say what an extra, undeclared ruleset gives (I suggest a warning: it can only add protection), and that "this plan has no rulesets" is told apart from "refused" and "timed out". "Protect production" is made on Day 2 (`new-project.md:78`), so `platformDrift` turns on after that step, not after Day 1.
- **SRE-R2-06 (criterion): edges of the measures table.** Does "share of releases" include rollbacks in its denominator? Is a release live from its production merge or its tag? "New commit" should ignore the bot's changelog and rebuild commits. A production merge with no tag (tagging is `continue-on-error`, `release.yml`) is printed, not dropped silently.
- **SRE-R2-07 (criterion): re-runs.** The CI page says "Don't re-run a failed workflow to see if it passes" (`ci-and-cost.md`). After "couldn't read" or a registry outage a re-run is the right move, so its outage steps should say so.

## D. What's good and should stay

- "Couldn't read" fails and is never "matches"; no token that can change a platform; `byHand` states what can't be seen.
- The cuts: the weekly job, the version file, incident names in tags, unit cost, and measures where nothing records a deploy.
- Release isn't blocked by a settings difference, so a fix or rollback can still ship.
- The analyzer last, with no secret and no saved token, and unread code failing.

**E. Claims wrong against the code:** one, "each pull request compares them" (rule 11). The required job also runs on pushes to `main` (`ci.yml:16-18`).
**Where checks ran:** this session, on `/tmp/rev-sre`; the simulation in `/tmp/sre2`. **Not checked:** the live rulesets API and what the job's token can read, how the host treats a re-run, and a real `ubuntu-slim` runner.
