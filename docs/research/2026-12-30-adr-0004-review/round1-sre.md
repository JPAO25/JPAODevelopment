# SRE review: ADR-0004, checkable architecture (branch checkout `/tmp/rev-sre`, commit `c521d02`), round 1, blind

## Verdict: go, with conditions

The shape is right: declared files, read-only comparison, inert opt-ins, reported durations that never fail a check. Three gaps block it as written. The weekly platform job can stop with nobody told (SRE-01). The DORA definitions give confident wrong answers for rollbacks, for incidents undone without a release, and for two of the three stacks (SRE-02). The analyzer's lockfile isn't read by the guards §4 names as its protection (SRE-03). Each needs a rule change and a fixture, not a redesign.

Paths: `CF` = `adapters/stack/cloudflare-supabase/templates`, `PY` = `adapters/stack/python-service/templates`, `BOT` = `adapters/stack/agent-bot/templates`, `COMMON` = `adapters/common/templates`. Outside docs were read from the vendors' own source repositories, because docs.github.com and dora.dev aren't reachable from this session. I therefore did not check DORA's wording.

## A. Blocking issues

1. **SRE-01: nobody notices when the weekly platform job stops (rule 11, §4, §6).** "Couldn't read is never matches" covers a run that starts. A run that never starts looks exactly like "matches": no issue.
   - The schedule is the unreliable kind. `adapters/ci/github-actions/ci-and-cost.md` says "Don't add schedules to GitHub. Its cron drifts by hours or skips runs"; its one exception, Dump, is allowed because "Health catches a missed night". The ADR names no such catcher and doesn't justify the exception.
   - GitHub's docs source (`events-that-trigger-workflows.md:1025`): "In a public repository, scheduled workflows are automatically disabled when no repository activity has occurred in 60 days."
   - §6 offers disabling the workflow in the host as the off switch, with no exception and no expiry. That bypasses the opt-in ratchet, silently and for good.
   - `core/process/fail-loud-and-observability.md` requires "a heartbeat ... check on every scheduled job". The dead-man's switch is REQ-003 P-2, deferred: a **hidden dependence on ADR-0003**. python-service and agent-bot have no Health at all (`adapter.json`: `"guard:health-fails-loud": {"none": "no health workflow"}`).

   **Condition:** the ADR names a watcher that doesn't run on the same schedule, on every stack. For example, a step of the Check job on pull requests reads the last *completed* `platform.yml` run on `main` and whether the workflow is enabled. If the last run is over 15 days old, was never made, or can't be read, it says so in the run summary, and Health (where there is one) reports it as a problem that opens its issue. **status-report** lists the last run's date. The host switch is described as temporary; the lasting off switch is the opt-in key with its exception. State why this schedule is allowed. A run with findings, or whose issue step failed, ends red.
   *Test:* `guard:platform-drift` fixtures: last run 16 days ago, no run ever, workflow disabled, and unreadable API each give a message; 6 days ago gives none. `guard:workflows` fails if `platform.yml` ships without the watcher.

2. **SRE-02: the delivery measures give wrong answers in ordinary cases (rule 13).** Checked against what the workflows really write:

   | Case | What the definition gives | Evidence |
   |---|---|---|
   | **Undo without a release** (platform rollback, kill switch, undoing a setting) | No later release names the incident, so the release that broke is counted **good** and recovery is missing. These are the *preferred* undos | `skills/production-incident/SKILL.md:41-42` puts them ahead of a release (`:43`); `skills/release/SKILL.md:34,36` |
   | **Undone now, fixed later** | Recovery runs to the fixing release, perhaps days after service came back | The same; Smoke and Health close their issue on recovery (`CF/github/workflows/smoke.yml:60-61`, `health.yml:82-83`), and the definition ignores that time |
   | **Rollback through Release** | It ships an old commit: its "lead time" is the commit's age. My simulation, with release.yml's own merge shape: lead 1 day, 1 day, then **31 days** for a rollback 3 hours after the release, with **0** new commits | `release.yml:192,214` tags a production merge whose second parent is the old commit |
   | **Two incidents, one release** | The input takes one `#nn`; the other is lost. Two releases naming one incident give two recovery times, and the ADR doesn't choose | Rule 13 |
   | **Closed, then reopened** | Undefined. The synced workflows look only for *open* issues and open a new one, so a flapping fault is many issues; and one open health issue collects unrelated faults as comments | `health.yml:81,86-87`; `smoke.yml:59,65-66` |
   | **Not an incident** | Health also opens its issue for an overdue restore drill or a stale dump. Named or counted, it marks a good release failed | `CF/scripts/ops-check.mjs:46,84`; `health.yml:79,82` |
   | **python-service** (no Release workflow) | The tag comes *before* the deploy, so "live" and "released" are guesses. A rollback deploys the previous tag and leaves **no record** | `PY/docs/runbooks/release.md`, steps 2 and 3, and "Deploy the previous tag"; the same order on PR 70 |
   | **agent-bot** | Rollback is pull requests, with no tag | `adapters/stack/agent-bot/skills/release.md`, "Rolling back" |
   | **Where the line lives** | "The tag's notes" is two places. Today the tag's message is only its name, and notes go on the release page. Tagging is also `continue-on-error`, so a release can have neither | `release.yml:198,212-216` |
   | **The host can't be read** | Only "no data" is defined, so a refused API call would look like an empty history | Rule 13; "Unreadable is not empty" in the fail-loud standard |

   **Condition:** rewrite the definitions so that:
   - a **release** is a trusted tag (`trustedReleases`, `release-check.mjs:94`); on a tag-only stack the table says "tags, not deploys";
   - **lead time** uses commits new to production since the previous release. A release with none is a rollback, left out of lead time and counted as rework;
   - an **incident** is an issue the owner marks as one (a label is enough), whether or not a release names it. Smoke and Health issues don't count until marked. The release live when it began is failed, once, however many incidents it has;
   - **recovery** ends at the issue's final close or the first release that names it, whichever is earlier; a reopened issue runs to its final close; a still-open one prints "unresolved";
   - the input accepts several incident numbers, validated as numbers and passed through `env`; the line's one place is named, and the hand-tagging step in the release runbook includes it;
   - **three outcomes**: a figure, "no data", and "couldn't read". Zero failures on a stack that doesn't record rollbacks prints with that limit beside it.

   *Test:* `guard:measures` has one fixture with a hand-computed answer for each row of the table above, plus a refused API call.

3. **SRE-03: the analyzer's lockfile isn't covered by the guards §4 relies on (rule 9, §4 "The required check job").** The mitigation is "Hashed lockfile, 14-day age (`guard:dependencies`, `guard:dependency-age`)". Neither guard reads a Python lock in `tools/`, on any stack. Node looks only for `tools/*/package.json` (`COMMON/scripts/dependencies.mjs:99`); Python reads the root `requirements.txt` and `tools/*/package.json` (`PY/scripts/dependencies.py:177,192,222`). I put `evil>=0`, unpinned and unhashed, in `tools/sast/requirements.txt` with `dependencyGuard` on, and ran both scripts:

   ```
   python: tools seen [] problems []   guard:dependency-age: 0 new pin(s) ... rc=0
   node:   node problems []            guard:dependency-age: 0 new lockfile entries ... rc=0
   ```

   So about 70 third-party packages would run on every pull request with a protection that passes because it read nothing.

   **Condition:** rule 9 says both guards are extended, on all three stacks, to the Python lock in `tools/sast/`: exact pins, sha256 hashes, the fixed index only, wheels only, and publish age for entries new against the base. The install uses `--require-hashes --only-binary :all:`. Decide how this behaves when `staticAnalysis` is on and `dependencyGuard` is off.
   *Test:* on a Node stack and on python-service, that same bad file fails `guard:dependencies`, and a pin younger than 14 days fails `guard:dependency-age`.

## B. Should fix

4. **SRE-04: the analyzer step adds outside dependencies to every pull request, and its time doesn't fit (rule 9, §6).**
   - **Registry outage.** §6 says it needs the registry "as `guard:dependency-age` does". It doesn't: dependency-age fetches only entries *new* against the base (`dependencies.mjs:139-140`), normally none. The analyzer would install every time, so an outage blocks every pull request, including agent-bot's rollback, which *is* a pull request.
   - **Vendor outage.** "Metrics are off" isn't enough. Version 1.190.0 also makes a version check to the vendor. With the vendor's site unreachable, metrics off and local rules, the same scan took **1m40s and 1m39s**, against **3.7s and 2.8s** with the version check off (two runs each, one CPU). It still reports "Scan completed successfully", so nobody would learn why Check got slow. D2's "sends nothing out" is also untrue until this is off.
   - **Time.** python-service and agent-bot stop Check at 10 minutes (`ci.yml:32` in each). Dependency age may take 5, and this step another 5, which leaves nothing for the tests: the job is cancelled instead of naming the step. `ubuntu-slim` is single-CPU and stops at 15.

   *Fix:* turn the version check off; cache the wheels by lockfile hash (the hashes are still verified); retry the install once; use a shorter step limit (2 to 3 minutes, from the measured 11 seconds plus 2) or raise the job's limit, so that step limits plus the tests fit; run on Node stacks inside a virtual environment; say whether a docs-only change runs it (it needn't); and write the outage path in the CI page: the opt-in key off with an expiring exception, in the same pull request. *Test:* `guard:workflows` checks the flags and that the step limits sum below the job's.

5. **SRE-05: the dated warnings reach nobody (rules 3, 5, 11; D5).** In Health a warning is only printed: `evaluate` keeps warnings out of `problems` (`ops-check.mjs:57-72`), the run exits 0, and the issue is *closed* (`health.yml:82-84`). In the check it's a `console.log` in a green run (`CF/tests/dated.test.mjs:24`). python-service and agent-bot have neither Health nor Release (`guard:dated`: `"warnOnly": "no Health or Release"`). `core/process/scaling-and-measurement.md` lists "Detection without action: a warning nobody has to act on" as an anti-pattern.
   - D5 (a) is a fair choice for ADRs and technologies, but it needs a reader: **status-report** lists passed review dates, and the weekly platform job lists them in its issue or summary.
   - `byHand` is different. It's the **only** control on the bypass list and every hosting, database and DNS setting. An entry past 92 days belongs in the platform issue, as a finding, on every stack. A future or malformed date is a finding too (as `ops-check.mjs:44-45` does for drills).

6. **SRE-06: reading `.node-version` breaks the production smoke test by hand (rule 12).** Started by hand, `smoke.yml` runs `main`'s workflow but checks out `ref: production` (`smoke.yml:36`), then sets up Node. If production's tree predates the file, the pinned setup action throws "The specified node version file ... does not exist" (its `src/util.ts:9-14`). That is the state from the upgrade's merge until the next Release, and again after a rollback to an older commit. The job then opens a false `smoke-production` issue, during an incident. *Fix:* take the version file from the workflow's own commit, or fall back to a stated version when it's missing. *Test:* the smoke job's setup step against a tree with no version file.

7. **SRE-07: the median check duration measures drafts (rule 12).** On a draft, Check stops after its first step and still ends green (`ci.yml:44-56`), docs-only changes skip the suite (`ci.yml:84-88`), and newer pushes cancel runs. The playbook tells everyone to open drafts, so the median would be mostly runs that tested nothing. *Fix:* count only completed, successful runs in which the full-check step ran, print the count, and report "docs-only" apart. *Test:* a fixture with 5 draft, 2 docs-only, 1 cancelled and 3 full runs gives the median of the 3.

8. **SRE-08: a permanent alarm on a free private repository, and an undefined noise level (rule 11).** GitHub's docs source (`repo-rules.md`): rulesets are available "in public repositories" on the free plan, and in private ones only on paid plans. The charter template's own example budget is "free plans only". There, every week "can't be read" or "missing" opens an issue that can't be cleared. *Fix:* let `config/platform.json` declare "rulesets not available on this plan" with an exception and an expiry, linked to a risk-register row, reported once and not as a match. Also say: a weekly comment only when the difference changed (edit the body otherwise), a new difference always comments, a failure to list issues doesn't create a duplicate, and a `concurrency` group. *Test:* a fixture for each.

9. **SRE-09: "revert the one pull request" doesn't work once a project has opted in (§6 "Rolling back").** The previous version's guard rejects the new keys. Running today's `optInProblems` on a record with `layers: true` gives `optIns: unknown key "layers"`: a red required check. Removing the key then trips the ratchet unless an exception is added (`playbook-guards.mjs:66-70`). *Fix:* write the real steps in `playbook-versions.md`: in the revert, remove the five new keys and add their exceptions, close the platform issue, and leave the seeded files. *Test:* `guard:upgrade` upgrades, opts in to all five, reverts by those steps, and the check passes.

10. **SRE-10: the analyzer skips `tests/` by default, and "one it should read" isn't defined (rule 9).** My scan listed "Files matching .semgrepignore patterns: 43", which included the guard tests under `tests/`. It also reads only files git tracks. *Fix:* ship an explicit ignore file as a control file, and compare the analyzer's scanned list with the project's source list (the one `guard:layers` uses). *Test:* a source file under an ignored path fails.

## C. Nice to have

- **SRE-11:** monthly costs and the unit don't belong in `config/platform.json`. It's a control file about protection, compared weekly; a quarterly cost edit there needs a security-minded owner review. Use a separate file, and list a stale cost in **status-report**.
- **SRE-12:** say in rule 13 which permissions `measures` needs (contents, issues, actions: read) and that it stops when the clone has no tags or is shallow, instead of printing "no data".

## Dependence on ADR-0003

Not required if the conditions hold, but the ADR should say so in §2.1. Two pieces lean on deferred work today: noticing that the weekly job stopped (P-2, SRE-01), and a reliable start, end and kind for an incident (P-3, SRE-02). python-service and agent-bot also have no Smoke or Health, so there *every* incident depends on the owner opening an issue: rule 13's "uses the issues that Smoke and Health open today" is true of one stack in three.

## D. What's good and should stay

- "Couldn't read" is never "matches", and the hidden bypass list is stated as a limit.
- No token that can change a platform; one issue; no detail about weak settings in a public repository.
- Durations are reported and never fail a check. "No data" is never 0.
- One analyzer with local, tested rules and no fetched packs. Leaving the running-site scan out (D3) is right for a static site.
- Being its own release, after ADR-0002's.
- An overdue ADR date not blocking a fix from shipping (D5 a), once somebody sees it.

## E. Claims in the design that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| The analyzer needs the registry "as `guard:dependency-age` does" (§6) | That guard makes no request unless a lockfile entry is new | `dependencies.mjs:139-140` |
| Its packages are protected by `guard:dependencies` and `guard:dependency-age` (§4) | Neither reads a Python lock in `tools/` | Run above; `dependencies.mjs:99`, `dependencies.py:177` |
| A passed date warns "in Health and in Release's summary" (rule 3) | Two of three stacks have neither; in Health a warning opens nothing | `adapter.json` `guard:dated`; `health.yml:82-84` |
| Rolling back is reverting one pull request (§6) | After opting in, the reverted check fails on unknown keys | `playbook-guards.mjs:43`, run above |
| "Sends nothing out" (D2) | A version check to the vendor runs unless it's turned off | Timed runs in SRE-04 |

**Where checks ran:** all in this session, on `/tmp/rev-sre` and scratch copies in `/tmp/sre-x`. Install measured here: 8.5 seconds, 345 MB, in line with §6. **Not checked:** a real `ubuntu-slim` runner, the live rulesets API, and DORA's published wording.
