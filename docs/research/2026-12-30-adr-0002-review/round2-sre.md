# SRE review, round 2: ADR-0002, agent limits in code (branch `claude/adr-0002-agent-limits`, commit `cc6b46b`)

Reviewed: draft v2, against the round 1 SRE findings, the resolution, the repository and GitHub's documentation. This session wrote neither the ADR nor round 1.

How each point is known is marked **ran**, **read** or **inferred**. *Closed* means the ADR's text now decides the point. Nothing is built yet, so no test it names has been seen to pass.

## Verdict: go, with conditions

Draft v2 settles 14 of the 15 numbered findings, and all the unnumbered ones. The layers, the opt-ins and the switch-off steps are sound. Two blocking points remain, and each needs a sentence or two:

- **SRE-02 (still open):** the exceptions don't cover a fix that undoes nothing, don't say the owner must approve, and let an owed review pass from view.
- **SRE-R2-01 (new):** the written rollback removes a check that is still required, so the rollback pull request can't merge.

Three further findings don't block.

## 1. Round 1 findings

| ID | Result | Evidence |
|---|---|---|
| SRE-01 | **Closed** | Rule 5: own workflow, runs on every push, body edit and change to ready, always reports. §10 step 4 and D2: the owner makes it required. Removing it safely is SRE-R2-01 (read) |
| SRE-02 | **Still open, blocking** | Section 2 below |
| SRE-03 | **Closed** | §6 now removes the keys with dated exceptions. With today's guard and all four keys: keeping them fails, removing them fails, removing them with exceptions passes. A later pull request can drop the exceptions (ran). The code-host half of the rollback is SRE-R2-01 |
| SRE-04 | **Closed** | Rule 9: every new case waits for `workflowHardening` and warns before it (read) |
| SRE-05 | **Closed** | §1 says the sandbox isn't enforced in hosted sessions. D1 states both choices and their cost. Rule 3 fails on a missing sandbox value or an unreadable file. Rule 1's table separates rules from sandbox (read) |
| SRE-06 | **Closed** | Rule 1: three skills start and end with the switch, checked from a fresh session and recorded. The status report has "not checked" as its own value. Unattended sessions never have it (read) |
| SRE-07 | **Closed** | §10 step 1 covers `adapters/ai/` before step 3 needs it. Rule 9 runs everything if the base's script can't be used. `scripts/check-scope.sh` still lacks the path today, as expected (read) |
| SRE-08 | **Closed** | §6: an unattended session refuses, and ends with a visible "blocked on" message (read) |
| SRE-09 | **Closed** | §6: one retry, and a checkout for the paths. §9: about a minute per run, up to 20. The cost before the opt-in is SRE-R2-03 (read) |
| SRE-10 | **Closed** | Rule 7: a new expiry approved by the owner is the way out, the file is a control file, and stacks without Health or Release only warn (read) |
| SRE-11 | **Closed** | §10 step 1: a job limit the runner honours. Rule 2: each AI adapter is scaffolded once. `check.yml` still says 25 minutes until then (read) |
| SRE-12 | **Closed** | Rule 8: fixed cases, a time limit, a printed seed (read) |
| SRE-13 | **Closed** | §6 names the way out for the sandbox and for a bad rule. §9: each stack ships the hosts its check needs (read) |
| SRE-14 | **Closed** | §10 step 1 fixes the templates (read) |
| SRE-15 | **Closed** | Rule 10: a bad release is fixed by a new patch version (read) |
| SRE-C3 | **Closed** | Rule 3: the guard prints what to add (read) |
| SRE-E1 to E6 | **Closed** | Each wrong claim is gone or corrected, in §6, rule 9, §1, §9, rule 7 and §10 step 1 (read) |

## 2. SRE-02: still open, blocking

**What works.** A revert has a path. A normal dependency bot update has a path. A person imitating the bot in a title doesn't get it, because the author decides.

**Can an urgent fix always merge? No.**
- The exception is for "a revert or incident fix that **names what it undoes**". Many incident fixes undo nothing: a supplier changed its format, a limit was reached, or an old bug surfaced. Round 1 asked for "names the incident **or** the reverted pull request". As written, a forward fix needs the full record, and two reviewers if it touches a high-depth path (read).

**Can the exceptions skip a review unnoticed? Yes, in three ways.**
- **The claim is the author's.** Any pull request can say it is a revert. The resolution says such a fix "still needs the owner's approval", but the ADR doesn't. New scaffolds do get it from the code host: CODEOWNERS has a `*` line and the setup steps ask for code-owner review. An upgraded project may not have it. CODEOWNERS is `seed`, and `prRecord` can be on without `controlFiles` (read). Without that review, the exception skips the only review there was (inferred).
- **The bot's note can be false.** "The owner's approval is the review" passes without checking that there is one. Lock files aren't control files on either Node stack (ran for one, read for the other). The author also stays the bot when someone else pushes to its branch, and `package.json` holds scripts as well as versions (inferred).
- **The debt can fade.** The due date asked for in round 1 is left to the requirement. "Until done" doesn't say what done is. The status report covers one period, by default since the last report (`skills/status-report/SKILL.md`, step 1). §8's measure counts an exception as success, so a project that always uses it scores full marks (read).

**Condition.** In rule 5 and §8:
1. The first exception covers "a revert or incident fix that names the incident or the pull request it reverts".
2. Either exception needs the owner's approval of the latest commit. `prRecord` is described as blocking only where the code host requires that approval for every path, and the opt-in step says so. Where the agent uses the owner's account (D4), the summary says "no separate approval".
3. The bot exception holds only if every commit is the bot's.
4. An owed review has a due date. It is done when a review naming the merged commit is recorded on that pull request. The status report lists every one still owed, whatever the period.
5. §8 counts exceptions separately, with those past due.

**Tests:** fixtures for a forward incident fix, a workflow revert and a bot update (pass with the note), and for a bot branch with another person's commit (fails). A hand check: a claimed revert with no owner approval can't be merged.

If the record job itself reads the approval, it must also run on a submitted review. An approval raises `pull_request_review`, a separate event from `pull_request` ([events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)). Otherwise the job stays red after the owner approves. Leaving approval to the ruleset avoids that and costs no extra run.

## 3. New findings

### SRE-R2-01: the rollback deadlocks on the record check (§6 "Rollback"). Blocking

The revert deletes the record workflow. In a scratch repository, the merge of `main` and the rollback branch had no workflow file left (ran). A `pull_request` run uses that merge. The record check would therefore never report on the rollback pull request, while the ruleset still requires it (inferred). GitHub leaves an unreported required check pending, which blocks the merge ([required checks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks), read).

§6 lists "stops requiring the record check" last. §9 has the right order for retiring rule 5: remove the workflow "after the owner stops requiring it". §6 also says `guard:upgrade` runs the steps, but a self-test can't run a ruleset change.

**Smallest fix:** in §6, "**First** the owner stops requiring the record check; then revert…". Add that `guard:upgrade` runs the file steps, and the ruleset step is checked by hand.
**Test:** the hand check in §10 does one rollback on the throwaway project with the check required.

### SRE-R2-02: "reads no outside content" can't be followed in an incident or a migration (§2 rule 1). Not blocking

The session with production switched on "reads no outside content". §4 counts database rows and web pages as outside text. But the production-incident skill has that session read the live site, telemetry, logs and run records. The apply-migration skill has it query the database and check the live site (read). A rule that can't be followed gets ignored, in the session where it matters most.

"No other thread or scheduled task runs" is also unclear. It could be read as stopping Health or the nightly dump, which an incident needs.

**Smallest fix:** "that session reads only what the task needs from the project's own systems, as data, and nothing else from outside". And "no other **agent** thread or scheduled **agent** task runs; Health and backups keep running".

### SRE-R2-03: projects pay for the record job before they want it (§2 rule 5, §9). Not blocking

Before the opt-in the job only passes with a notice, yet each run costs about a minute, up to about 20 on a busy pull request. The estimate agrees with the adapter's own figure for an early stop (`adapters/ci/github-actions/ci-and-cost.md`). It buys nothing. ADR-0001 rule 3 says a new guard is inert until the opt-in. Rule 2 already lets a file wait for an opt-in key (read).

**Smallest fix:** the record workflow's entry waits for `prRecord`, in the stack's list too. Drop "or before the opt-in" from rule 5 and the last sentence of that point in §9. Say that a newer run cancels the older one.
**Test:** `guard:upgrade` shows no record workflow before the key, and the file after it.

### SRE-R2-04: most hand checks have no trigger for doing them again (§8, §9, §10). Not blocking

Section 4 has the list. Two problems stand out:
- §9 says the **skill-review** cycle covers changes in the three platforms' formats. It doesn't. The register's fingerprint reads only a skill's own folder (`scripts/skill_register.py:25-37`), and the skill-review skill doesn't mention adapters (read). Nothing brings anyone back to an adapter's table.
- Nothing notices that the record check isn't required. A project can set `prRecord` and look protected while a red result blocks nothing.

**Smallest fix:** one line in §10. Each check records its date and is repeated after a change to the agent's account, a connector, a ruleset or a surface in use, and at least every 90 days. The status report lists those past due. In §9, replace the skill-review claim with that line.

## 4. Hand checks: who and when

| Check | Who | Trigger to repeat |
|---|---|---|
| A fresh session can't reach production | Owner | Yes: every release. The three skills also check after a migration or incident. "Every release" should say whose: the project's |
| The agent is refused a merge, a control-file approval and a Release run | Owner | **None** |
| The table of what applies on each surface | Owner | **None that works** (SRE-R2-04) |
| Whether a second session gets production while it is on | Owner | **None**; a connector change can alter it |
| A `.skill` file verifies; one from a branch is refused | Owner | First half: each install, through `BOOTSTRAP.md`. Second half: **none**; after a change to the Release workflow is enough |
| Immutable releases are on | Owner | **None**; look at the newest release each time |
| The record check is required, and blocks an empty record | Unclear: §10 step 4 says "Same" | **None**, and it isn't in the hand-check row |
| D4's accepted gap | Owner | Yes: 30 days |
| ADR-0001's checklist A, needed first | Owner | Not run yet (`docs/adr/verify-by-hand.md`) |

## 5. What could be cut

Draft v2 has 4,069 words and v1 had 2,666 (ran). These cuts lose no rule, test or owner decision:

1. **§9 "Exit cost" table:** rules 3, 5, 7 and 9 say the same thing. One sentence covers them: "Don't set the key; once set, an expiring exception." Keep the order for rule 5 and the note for rule 2.
2. **§1:** cut the "Still missing" list to one line per gap. Rule 9 repeats its details. Drop the sentence on pull request #70, which will date.
3. **§4:** the mitigation cells restate rules 1, 3, 5 and 10. Keep the rule number, the guard and "Left over".
4. **Rule 1, Config,** and **§1 "Command rules aren't a wall"** both say config isn't a boundary. Keep the rule.
5. **§8, second measure** (`guard:agent-limits` passes on every scaffold): it is a test, already in §10 step 3.
6. **§9 "Naming matters in layer 2 only":** rule 1 already says "not by its name".
7. **"What it does not do", second point:** the same as §4's third row.
8. **D1 and D4:** move the platform details to the Claude adapter's README. Keep each option, its cost and the recommendation.
9. **Rule 10:** the exact list of what the self-test checks belongs in the requirement.

## 6. Notes, not findings

- A failed API call after one retry blocks the merge. That is right. In a long code-host fault, the owner's way out is to stop requiring the check for a while. One line in the runbook would help.
- A commit message that skips CI leaves the required check pending. A new push clears it.
- Not checked: the live rulesets, the hosted-session behaviour, a real rollback on GitHub, and how GitHub bills these runs. The full self-test wasn't run.

## 7. Commands run

- A Node script that imports `optInProblems`, `ratchetProblems` and `CONTROL_FILES` from the agent-bot stack's `playbook-guards.mjs`: the rollback with four unknown keys, and which dependency files are control files.
- A scratch Git repository: a revert of a commit that adds a workflow, merged with a newer `main`.
- `scripts/selftest.sh --quick` in copies of the repository, before and after this report was added: all quick checks passed.
