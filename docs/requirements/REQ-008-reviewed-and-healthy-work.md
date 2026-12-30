# REQ-008: The owner sees how each change was reviewed, and nothing goes stale unseen

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the [Definition of Success](../definition-of-success.md), items 1, 6 and 9. **Priority:** Must. **Release:** unplanned (after ADR-0002 is accepted)
**From:** [ADR-0002](../adr/0002-agent-limits-in-code.md), rules 4, 5, 6, 7 and 8, its rollback (§6), and its [review](../research/2026-12-30-adr-0002-review/README.md)
**Depends on:** ADR-0002 accepted, with D2, D3 and D4 decided; the release that carries #70; REQ-007's workflow guard (AC-22 to AC-24) and opt-in file list (AC-12 and AC-13)

## Why

The owner merges on the strength of a review they didn't see. This shows whether that review happened, asks more of risky changes, and brings up stale branches and old toggles.

**For whom:** the owner, who merges; each project that opts in; people who use a feature that calls a model.

**How to read the criteria.** "If D2 is (a)" marks a criterion written for the recommended option; another choice changes it. "By hand" means a dated step in [verify-by-hand.md](../adr/verify-by-hand.md). A fixture is a small good or bad example that a test must pass or fail. "The record check" is rule 5's check of a pull request's record.

## Acceptance criteria

### The pull request's record (rule 5)

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | Nothing about pull requests changes until a project sets `prRecord`. Then the record check runs on every push, body edit and change to ready, and always reports. A draft passes with a notice. | `guard:upgrade`: no record workflow before the key, also when the old drift script does the first `--apply`. `guard:pr-record` fixtures: a draft; the same pull request once ready. `guard:workflows`, with AC-2's fixtures | — |
| AC-2 | A body edit never cancels or skips the project's tests. A newer record run cancels the older one. | `guard:workflows`. The record workflow has its own concurrency group, a fixed job name, and the triggers `opened`, `synchronize`, `reopened`, `ready_for_review` and `edited`. **Fails:** `edited` in `ci.yml`; an `if:`, `paths` or Check's group on the record job | — |
| AC-3 | If D2 is (a): the check fails unless the body has a requirement, ADR or risk ID, and a "Code review" section naming the reviewed commit. High depth needs two reviewers. A removed test needs a reason. Each failure says what to add. | `guard:pr-record`. **Fails:** no record; no ID; no review section; one reviewer at high depth; a deleted test file, and a test removed by name, with no reason. **Passes:** a full record; each removed test with its reason | — |
| AC-4 | A review counts only for the commit it read. Later changes to docs other than control files, and clean merges from `main`, don't make it old. | `guard:pr-record`. **Fails:** a stale commit; an unreachable commit; a merge with a hand-made conflict fix. **Passes:** a clean merge; a later change to an ordinary doc | — |
| AC-5 | How deep the review must be comes from the changed paths, whatever the body says. The output never says "low risk". | `guard:pr-record`. **High depth, one fixture each:** a control file, a migration, a workflow, a dependency file, an access path and an interface path; one with a body that claims low risk. **Full record needed:** only the risk register; only `docs/flags.md`. **None needed:** only ordinary docs | — |
| AC-6 | Over 400 changed lines, the check warns unless the body says why. It never fails for size. | `guard:pr-record`: 400 lines (nothing); 401 (a warning); 401 with a reason (nothing); a large lock or generated file (not counted) | — |
| AC-7 | A pull request can't quietly loosen the rules it's checked by. If the base has no copy of them, its own is used, and the output says so. | `guard:pr-record`: changed rules, with the base's copy used; no copy in the base | — |
| AC-8 | The check never passes because something broke. It ends within two minutes, retries its one API call once, then fails. | `guard:pr-record`: a failed call; a call that works on the retry; a long file list, read whole from a checkout | — |
| AC-9 | An urgent fix can pass before its review. The summary says "review owed", and shows the reason as the author's claim. | `guard:pr-record`. **Passes with the note:** a revert of a workflow change that names its pull request and matches it; a forward fix that names its incident. **Fails:** a revert that differs from what it undoes and names no incident; an urgent claim that names neither | — |
| AC-10 | An owed review stays in view until it is done. A tracker item is due within five working days. Only a review of the merged commit, recorded on the pull request, closes it. | **skill-review** of **status-report**, with cases. **Listed, whatever the period:** an open owed review; one past due; an urgent fix merged with no tracker item. **Still open:** an item closed with no recorded review. Exceptions are counted apart from reviewed work | — |
| AC-11 | A normal dependency-bot update passes as "the owner's approval is the review". Anyone else's change on that branch doesn't. | `guard:pr-record`, with the fixtures below; `guard:sbom` for the bill of materials | — |

**Fixtures for AC-11:**

- **Passes with the note:** versions in dependency files and their lock files; action pins plus the regenerated bill of materials; the same with a clean merge from `main`. Also a second author's commit that changes only the bill. The agent's account pushes that commit, not the owner, because the last to push can't approve.
- **Fails:** a person claiming to be the bot; a bot change that touches `src/` or any one other file; a bot branch with another person's change; a hand-edited bill. A bot's name without a verified signature also fails.

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-12 | If D2 is (a): once the owner sets the ruleset, no pull request merges without the record check and code-owner approval of its latest commit (AC-15 has the one exception). The opt-in step sets both, and names the workflow on the project's CI page. It says that a new push clears a check left waiting by a skipped run. | By hand: an empty record, and a claimed revert without the owner's approval, can't be merged. Every stack's check passes after the opt-in step. Review of the opt-in step, in the setup steps and the changelog | — |
| AC-13 | The status report says whether the record check and the approval are each required. "Not checked" is never shown as required. | **skill-review** of **status-report**, with cases: required, not required, not checked | — |
| AC-14 | The owner can always merge an urgent fix. The agent's account opens it and pushes last, so the owner can approve. If the owner opened it or pushed last, the guide gives two ways: the agent's account opens it again, or approval stops being required for that merge. If the record job breaks, the owner stops requiring it for a while. | By hand, in the rollback (AC-16): the owner makes the settings-file change, the agent's account pushes it, and it merges. Review of the guide | — |
| AC-15 | Where the agent uses the owner's account (D4), the ruleset doesn't require approval, and the summary says "no separate approval". The guide says the merge is then the only yes, and that the agent could press it as the owner. | `guard:pr-record`: a pull request opened as the owner. Review of the guide | — |
| AC-16 | A project can go back to the last playbook version, with the record check required, and return later. First the owner stops requiring the check. One pull request then reverts the upgrade, and removes the opted-in files and keys, each key with a dated exception. | `guard:upgrade`: a fixture with all four keys on follows the written file steps, and the older version's check passes. Review: `playbook-versions.md` has the order, when the exceptions can go, and when to require the check again. By hand: one rollback, repeated only after a change to the record or Release workflow | — |

### Features that call a model (rule 4)

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-17 | A project building such a feature finds one standard, `core/engineering/ai-features.md`, with the eight points below. Its kill-switch line points to baseline rule 37. | Review against the eight points; `validate.py`: listed in `index.json`, and tool-free | — |
| AC-18 | Each such feature is reviewed against that standard before it merges, and a model key in the repository fails the check. | Review: the pull request answers each point. `guard:secrets`: a planted model key fails | — |

**The eight points for AC-17:**

1. The model and prompt are versioned in the repository.
2. An evaluation set with hostile inputs runs before either changes.
3. Outside text and the model's output are untrusted.
4. A prompt holds no secret and no other user's data.
5. Tools get the least access.
6. A person says yes before anything that can't be undone.
7. Each call and each day has a cap.
8. A kill switch works without a deploy.

### Small, moving work and expiring toggles (rules 6 and 7)

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-19 | A refactor arrives in its own pull request, not mixed with a change in behaviour. | Review: the **code-review** skill's steps ask for it | — |
| AC-20 | The status report lists each branch with no commit for two working days. | **skill-review** of **status-report**, with cases: a branch quiet for two working days (listed); one quiet only over a weekend (not listed) | — |
| AC-21 | With the `flags` key on, a release toggle in `docs/flags.md` warns from 14 days before its expiry. Once past it, Health and Release fail and name the toggle and its owner. A stack with neither only warns. | `guard:dated`: 15 days before (nothing); 14 days (a warning); past the date (a failure; a warning on a stack with neither); no key (nothing); no `docs/flags.md` (nothing); a toggle with no owner or no expiry (a failure that names it) | — |
| AC-22 | An agent can't extend a toggle without the owner. For an urgent fix, the owner approves a new expiry and Release passes. A permanent kill switch needs no expiry. | `guard:control-files`: with the key on, a change to `docs/flags.md` is listed for the owner. `guard:dated`: past the date, then with a new one. Review: the guide says a kill switch isn't listed as a toggle | — |

### Tests that are themselves tested (rule 8)

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-23 | If D3 is (a): no project gets a mutation tool or a new dependency. The standard says tests of pure logic are checked by hand. It says any later tool has a time limit and reports "did not run", never "passed". | Review of the standard; `guard:scaffold`: no new dependency | — |
| AC-24 | Hostile input never crashes a parser of untrusted input or gets through. A failure can be repeated from its printed seed. | Review: the standard asks for property tests with a fixed number of cases, a time limit and a printed seed. Each such parser's pull request has them | — |

## When things go wrong

| Situation | What the owner sees | Criterion |
|---|---|---|
| The body is empty, or edited after the review | A failure that says what to add; each edit runs the check again | AC-1, AC-3 |
| A commit lands after the review | The review counts as old | AC-4 |
| The code host's API is down | One retry, then a failure, never a pass | AC-8 |
| Production is broken and there's no time for a review | "Review owed", with a date | AC-9, AC-10 |
| Someone adds a commit to the bot's branch | The exception no longer applies | AC-11 |
| `prRecord` is on, but the check isn't required | The status report says so | AC-13 |
| The record job itself is broken | The guide's way to merge without it | AC-14 |
| The upgrade must be undone | Written steps, starting with the ruleset | AC-16 |
| An expired toggle blocks an urgent release | The owner approves a new expiry | AC-22 |
| A test tool runs out of time | "Did not run", never "passed" | AC-23 |

## Security acceptance criteria

| ID | Who may and may not | Input accepted and refused | Limits per caller | Data stored, how long, who reads it | Sent outside, to whom | When it fails | Proof | Evidence |
|---|---|---|---|---|---|---|---|---|
| SEC-1 | Anyone who can open a pull request can start the record job. It has no secret and no write access | The title and body are untrusted: read as data, never run, never printed. Fixture: a body with a script and a workflow command | Two minutes, one API call and one retry; a newer run cancels the older | Nothing beyond the job's log | Nothing beyond the code host | It fails; it never passes | `guard:pr-record`, `guard:workflows`; AC-1, AC-2, AC-7, AC-8 | — |
| SEC-2 | Only the owner's approval lets an exception merge. Neither the author nor the bot can give it | A claim in the body is shown as a claim. The bot is known by verified signatures, not its name | One owed review per urgent fix, due in five working days | The owed review, in the tracker until it is closed | Nothing | It stays listed as owed | AC-9 to AC-12; by hand: a claimed revert without approval is refused | — |
| SEC-3 | A model feature's tools get the least access. A person approves what can't be undone | Outside text and the model's output are untrusted, with hostile inputs in the evaluation set | A cap per call and per day | No secret or other user's data in a prompt | The feature's ADR or pull request says what each request sends, and to whom | The kill switch stops it without a deploy | AC-17, AC-18 | — |

**Left over, and stated to the owner:** the record is the author's claim. It isn't proof that a review happened.

## Out of scope

- What an agent can reach, its config, and the workflow rules: REQ-007.
- Proving that a review was good, or reading its findings.
- Failing a pull request for its size, or merging or closing one automatically.
- A mutation-testing tool, if D3 is (a).
- A guard only for toggles, or a new kill-switch guard.
- Building any feature that calls a model.

## First slice and order

**Thinnest first slice: AC-21 and AC-22.** `guard:dated` reads `docs/flags.md` behind the `flags` key. It uses a guard that already exists, needs no ruleset, and touches nothing in a project without the key.

**Then the record check** (ADR-0002 §10, step 6), after REQ-007's steps 2 and 5. Its smallest useful part is AC-1 to AC-3 and AC-8. The owner requires it only when AC-9, AC-11, AC-12 and AC-14 also pass, or an urgent fix could be stuck. AC-16's steps are written before that. The rest is step 7: AC-17 to AC-20, AC-23 and AC-24.

## Ready to start (Definition of Ready)

- [x] Every criterion has its proof named
- [x] One owner
- [ ] Split into tasks of about 6 files and 2 criteria (the **plan-implementation** skill)
- [ ] Dependencies named, none blocked: waits on ADR-0002's acceptance, the release that carries #70 and REQ-007
- [x] An ADR: ADR-0002
- [x] Security acceptance criteria filled in
- [ ] Owner decisions D2, D3 and D4 made, and the criteria marked with them confirmed

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0002](../adr/0002-agent-limits-in-code.md), rules 4, 5, 6, 7 and 8 |
| Pull requests | — |
| Tests | — |
| Depends on | REQ-007; ADR-0001 rules 3 and 12 |
| Replaces | REQ-002's provisional P-2 to P-6, once ADR-0002 is accepted |

**Criteria by rule:** rule 4: AC-17 and AC-18. Rule 5: AC-1 to AC-16. Rule 6: AC-19 and AC-20. Rule 7: AC-21 and AC-22. Rule 8: AC-23 and AC-24.
