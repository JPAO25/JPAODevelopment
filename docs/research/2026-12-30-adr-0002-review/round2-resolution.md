# ADR-0002 review, round 2: resolution

**First, a confirmed gap in what ships today (SEC-R2-01).** The hosted stack's Release checks who started a run, but not who re-ran it. `github.actor` is checked at lines 57 and 155 of `adapters/stack/cloudflare-supabase/templates/github/workflows/release.yml`, and `triggering_actor` appears nowhere in that file. GitHub's documentation says anyone with write access can re-run for 30 days, with the first person's privileges. The job then takes the newest `main`. The fix is step 1 of the plan, and it waits for nothing. It is a small bug fix, so it doesn't need this ADR accepted first. **One thing the reviewer didn't list:** a re-run uses the original commit, so it also uses the old workflow (inferred from the documentation). Releases started before the fix stay open to re-runs for up to 30 days, so the owner deletes those runs after upgrading.

**Resolver:** a separate session on the strongest model, neither author nor reviewer (adr-review step 5), 2026-12-30.
**Input:** draft v2 ([draft-v2.md](draft-v2.md); only its relative links changed), [round1-resolution.md](round1-resolution.md) and the three round 2 reports. **Output:** draft v3, in place at [docs/adr/0002-agent-limits-in-code.md](../../adr/0002-agent-limits-in-code.md).

## Summary

33 rows: 3 round 1 findings left open, 22 new findings (6 blocking, 11 should fix, 5 nice to have or not blocking) and 8 wrong claims. Wrong claims have IDs here as `<ROLE>-R2-E<n>`, in the order of each report's table.

| Outcome | Count |
|---|---|
| Accepted | 32 |
| Rejected | 0 |
| Owner decision | 1 (SEC-01 → D4) |

**Accepted by a different mechanism**, so the reviewer can contest it:
- **The bot's commits (DEV-R2-02 against SRE-02 and SEC-R2-08).** Two reviewers want every commit to be the bot's. The third shows that each update needs a regenerated bill of materials. Nothing in the templates regenerates it on the bot's branch, so someone else must commit it, and both conditions together would block every update. One exception settles it: a commit that changes only that file, whose content `guard:sbom` compares exactly.
- **The record workflow's opt-in (SRE-R2-03 against the developer's note on DEV-06).** A key on an entry in the stack's main list doesn't work: today's drift script ignores it and writes the file. A separate list does work. Both were run here.
- **The re-run guard (SEC-R2-01)** warns until `workflowHardening` is on, by ADR-0001 rule 3. The fixed workflow itself arrives with the upgrade, because it is a `sync` file.
- **Owed reviews (SRE-02 with DEV-R2-05)** are tracker items, closed only by a review recorded on the pull request.

**Length:** 3,914 words, against 4,061 for v2. The target of 3,300 was missed. The cuts were taken, but the accepted conditions added most of it back. What remains is rules, guards, owner options, left-over risks and hand checks.

**Checked here.** *Run*, in `/tmp`:
- a fresh agent-bot project with one action pin changed: `guard:sbom` failed, then passed once the file was regenerated;
- `--apply` with today's drift script against a list entry with an opt-in key (written) and a separate list (not written).

*Read in the code:* every file and line named below. *Read in public documentation* (some as stored copies): re-runs, the two actor values, required checks that never report, and connectors in project threads. *Not re-run:* the reviewers' Release, rollback and inherited-permission trials. *Not tried:* anything on the live code host.

## Developer

| ID | Severity | Outcome | What changed, or the evidence | For the requirement |
|---|---|---|---|---|
| DEV-03 | Blocking (round 1) | Accepted (with DEV-R2-02) | §2 rule 5, exception 2 | As DEV-R2-02 |
| DEV-R2-01 | Blocking | Accepted | §2 rule 2: stack values come from `adapter.json`, read from the playbook in hand. Confirmed: `playbook-drift.mjs:33-35` leaves an unknown placeholder as it is | For every stack with the Claude adapter, on a new scaffold and a second `--apply`: the file parses and holds that stack's commands and hosts |
| DEV-R2-02 | Blocking | Accepted | §2 rule 5, exception 2. Confirmed by a run | Pins plus the regenerated file pass; one other file fails; a second author's commit to only that file passes. The agent's account pushes it, since the last pusher can't approve |
| DEV-R2-03 | Should fix | Accepted | §2 rule 5: "docs other than control files", in both places. Confirmed: `check-scope.sh` calls the risk register docs | A change to only the risk register, and to only `docs/flags.md`, needs the full record |
| DEV-R2-04 | Should fix | Accepted | §2 rule 5: clean merges from `main` don't make a review old | A clean merge passes; one with a hand-made conflict fix fails |
| DEV-R2-05 | Should fix | Accepted (with SRE-02) | §2 rule 5, exception 1 | A revert that differs from what it undoes must name an incident instead |
| DEV-R2-06 | Should fix | Accepted | §2 rule 3: exact shipped lines, and "the rest wasn't read" | A missing line fails; an extra line shows in the summary |
| DEV-R2-07 | Should fix | Accepted | §10 step 6's exit condition; the blocked merge moved to the hand checks | — |
| DEV-R2-08 | Nice to have | Accepted | §2 rule 5: rules from the base when it can | With no copy in the base, the pull request's own is used and the output says so |
| DEV-R2-09 | Nice to have | Accepted | §10: rule 10 is its own step (3); step 2 covers Release's job limit. Confirmed: `release.yml:83` runs the full self-test under 10 minutes | Time the self-test on the smaller runner |
| DEV-R2-E1 | Wrong claim | Accepted | Round 1's row on DEV-06 was wrong: rule 3 never said `generic` passes | A scaffold with `generic` and every key on passes with "nothing to check" |
| DEV-R2-E2 | Wrong claim | Accepted | As DEV-R2-04 | — |
| DEV-R2-E3 | Wrong claim | Accepted | As DEV-R2-01 | — |

## Security

| ID | Severity | Outcome | What changed, or the evidence | For the requirement |
|---|---|---|---|---|
| SEC-01 | Blocking (round 1) | **Owner decision: D4** | D4 has the three facts: (a) is as exposed as (b) until the account works; hostile text can steer the agent into it; (b) also loses control-file review. It names where an acceptance is recorded, and recommends (c) now, then (a) | From each surface: a merge, a control-file approval, and a run or re-run of Release are refused, on the playbook's repository too |
| SEC-R2-01 | Blocking | Accepted | §1; §2 rule 1 (code host) and rule 9; §10 step 1 and the hand checks. Confirmed, as above. The playbook's own Release checks both accounts in all three jobs (`.github/workflows/release.yml:24`, `:81`, `:146`) | A fixture missing either check fails with the key on and warns without it. The changelog tells the owner to delete earlier Release runs |
| SEC-R2-02 | Blocking | Accepted | §2 rule 1 ("Switching off"); §10's first hand check. Confirmed: the projects page says turning a connector off "removes it from that thread" and sets the default for new ones | Steps per supplier to disconnect or revoke. By hand: a thread open since before the switch-on |
| SEC-R2-03 | Blocking | Accepted | §2 rule 1 ("That gives access"). Confirmed: `roles-and-go-aheads.md:36` and the **production-incident** skill, step 2 | `guard:production-switch` fails when a skill loses its go-ahead step |
| SEC-R2-04 | Should fix | Accepted (with SRE-R2-02) | §2 rule 1 ("While it's on", and connections in project threads) | — |
| SEC-R2-05 | Should fix | Accepted | §2 rule 1 ("Reach") | — |
| SEC-R2-06 | Should fix | Accepted | §2 rule 3: every difference and every `.mcp.json` server is listed; `agentLimits` alone fails | Fixtures: a plugin entry, a wider list, a server, `agentLimits` without `controlFiles` |
| SEC-R2-07 | Should fix | Accepted | §2 rule 9: inherited permissions count | The reviewer's workflow, in every copy of the guard |
| SEC-R2-08 | Should fix | Accepted, one part by a different mechanism | §2 rule 5, both exceptions | How a commit is proved to be the bot's: a verified signature, not only the author's name |
| SEC-R2-09 | Should fix | Accepted | §4, `.skill` row; §10's second hand check | — |
| SEC-R2-E1 | Wrong claim | Accepted | As SEC-R2-03; rule 1 says no platform keeps it to one session | — |
| SEC-R2-E2 | Wrong claim | Accepted | As SEC-R2-02 | — |
| SEC-R2-E3 | Wrong claim | Accepted | As SEC-R2-04 | — |
| SEC-R2-E4 | Wrong claim | Accepted | The diagram: production needs the switch, then a go-ahead for each action; project threads skip the config | — |
| SEC-R2-E5 | Wrong claim | Accepted | Rule 9's title is now "harder to turn"; §4 states what's left over | — |

## SRE

| ID | Severity | Outcome | What changed, or the evidence | For the requirement |
|---|---|---|---|---|
| SRE-02 | Blocking (round 1) | Accepted, one part by a different mechanism | §2 rule 5: an incident or a reverted pull request; the owner's approval of the latest commit on every path; bot commits; a due date, what closes the review, and a report whatever the period. §8 counts exceptions apart. The ruleset holds the approval, not the job, as the reviewer preferred | Fixtures: a forward incident fix, a workflow revert and a bot update pass with the note; a bot branch with another person's change fails. By hand: a claimed revert without approval |
| SRE-R2-01 | Blocking | Accepted | §6 "Rollback"; §10's fourth hand check. Confirmed in GitHub's documentation: a required check that never reports blocks the merge | The order in `playbook-versions.md`. `guard:upgrade` runs the file steps |
| SRE-R2-02 | Not blocking | Accepted (with SEC-R2-04) | §2 rule 1 ("While it's on") | — |
| SRE-R2-03 | Not blocking | Accepted, by a different mechanism | §2 rules 2 and 5; §9 (cost only after the opt-in) | `guard:upgrade`: no record workflow before the key, also when the old script does the first `--apply` |
| SRE-R2-04 | Not blocking | Accepted | §10's last paragraph; §9 no longer relies on **skill-review**. Confirmed: `skill_register.py:25-37` reads only the skill's folder. The status report says whether the record check is required | "Not checked" is never shown as required |

**The SRE's notes:** rule 5 gives the way out when the job breaks. A commit message that skips CI leaves the check pending, so the opt-in step should say that a new push clears it.

**Cuts not taken:** the diagram stays, corrected, because the standard asks for one. The §4 table keeps its columns for the same reason. The REQ-002 table moved here, with a one-paragraph map left in the ADR.

## Answers to REQ-002

`0001/` marks a finding from ADR-0001's review.

| Practice or finding | Answered by |
|---|---|
| P-1 (BP-07); 0001/DEV-05, 0001/ARCH-05 (both blocking), 0001/ARCH-E3, 0001/SEC-06; Q-1 | Rules 1 to 3, D1, D4. "Production read-only" becomes D5. Q-1: (a), as the second layer |
| P-2 (BP-01) | Rule 4 |
| P-3 (BP-09); 0001/SEC-10, 0001/DEV-14 | Rule 5, D2. The depth table is already in the **code-review** skill |
| P-4 (BP-10) | Rules 5 (size) and 6 |
| P-5 (BP-11) | Rule 7 |
| P-6 (BP-14); 0001/SRE-10 | Rule 8. Mutation testing is deferred (D3) |
| P-7 (BP-20); 0001/SEC-08 | Rule 9 |
| P-8 (BP-21); 0001/SEC-05, 0001/SEC-07, 0001/SEC-E4, 0001/DEV-15, 0001/SRE-12 | Rule 10. The split build exists |
| 0001/SEC-E5 ("no merge" isn't config) | Rule 1, code host |
| 0001/ARCH-07 (guard IDs), 0001/ARCH-12 (exit cost) | Each rule's "Enforced by"; §9 |

## Round 1 cases that must reach the requirement files

These live only in [round1-resolution.md](round1-resolution.md). If one is missing from the requirements, its finding reopens. Round 2's own cases are in the last column above.

| Rule | Cases |
|---|---|
| 1 | Supplier scoping per stack, with no write connection where hosting can't be split (SEC-02). Where the switch is recorded; "not checked" is never shown as off; the skills' context budgets hold (SRE-06). A README row says "not protected" where a refusal fails (SEC-01) |
| 2 | Each file is read from its own adapter's folder; an excepted key doesn't report files `retired`; an unknown `adapters.ai` fails by name (DEV-06). `adapters/ai/` is covered in the scope script, the packaged skill, and the template-exists and duplicate checks; an AI-only change runs the full self-test; one scaffold runs from the unpacked skill (DEV-08, SRE-07) |
| 3 | An upgrade fixture with its own agent config passes with no opt-in; new CODEOWNERS files have the lines (DEV-01). Good and bad fixtures per adapter; letter case and account connectors by hand; whether Codex can deny `.env` reads (DEV-04). Pasting the printed rules passes (DEV-07). The sandbox probe on each surface (DEV-10, SRE-05). Off or missing values, hooks and malformed files fail (SEC-03, SRE-05). The list of hidden credential files and variables (SEC-07). The guard joins `MUST_RUN`; a missing CODEOWNERS line fails (SEC-09). Steps for unattended runs (SRE-08). Each stack's check passes inside the sandbox on its first run (SRE-13) |
| 4 | The kill-switch line points to baseline rule 37 (DEV-13) |
| 5 | Fixtures: missing record, bot, a person claiming to be the bot, draft, failed call, no key (DEV-03); a deleted test file and a test removed by name (DEV-05); a stale commit, an access path, an unreachable commit (SEC-08); a bot change that touches `src/` (SRE-02). The trigger list, own concurrency group, fixed job name and state read at run time; `guard:workflows` fails on `edited` in `ci.yml`, or an `if:` or `paths` on the job (SRE-01). A newer run cancels the older one; paths come from a checkout (SRE-09) |
| 9 | A missing `id-token` list means an empty one; the job is named (DEV-02). One Python copy for quick mode, with a bad fixture per case (DEV-11). What "a job that pushes" is; the safe-expression list; Node and Python; every scaffold passes with the key on (DEV-12). The three bad workflows and the script-input case; the outsider triggers (SEC-04). One upgrade fixture: warnings, then failures (SRE-04). No scope script in the base runs everything (SRE-07) |
| 10 | The list of steps allowed in the attesting job; a build job with write access, or an attesting job that checks out code, fails (DEV-11). The exact flags, and a missing one fails; a branch build is refused by hand (SEC-05). One list of older sums; what immutable releases cover for older releases (SEC-10) |
| Rollback | The steps in `playbook-versions.md`, including when the exceptions can go (SRE-03) |

## Changed passages for each blocking finding

Each reviewer confirms only these. The text is copied from draft v3; only a relative link differs.

### DEV-R2-01 (rule 2)

> - Deploy commands and check hosts come from each stack's `adapter.json`, read from the playbook in hand, not the project's record.
>
> *Enforced by* `guard:scaffold` (every AI adapter once; the config parses and holds its stack's commands) and `guard:upgrade`.

### DEV-03 and DEV-R2-02 (rule 5)

> - **Exception 2, the dependency bot:** only versions in dependency files, action pins and the regenerated bill of materials changed. Every commit is the bot's, except one that changes only that bill, which `guard:sbom` proves. It passes as "the owner's approval is the review".

### SEC-01 (D4; closes when the owner decides)

> | D4 | Where the agent can only act as your GitHub account, it may be able to merge or press Release as you, by mistake or steered by hostile text. What then? | (a) Give it its own account, and accept the gap as a High for 30 days until that works; until then you are as exposed as under (b) (b) Keep your account and renew that acceptance every 30 days. Nothing to set up. But only an instruction protects production, and your review of control files no longer separates you from the agent (c) Don't use those surfaces on a repository that can release. Closed now, but no project threads there | **(c) now, then (a)** once the new account passes its hand check there. Only (c) keeps your production rule from today. It pauses project threads on those repositories, this playbook's included. The account is untried in threads: if it fails, stay on (c) or choose (b). Record any acceptance, with its expiry, in the project's risk register; for this playbook, under "Known limits" in the [delivery record](../../adr/delivery-record.md) | |

### SEC-R2-01 (§1, rules 1 and 9, §10)

> - **Others can re-run Release.** The stack's Release checks who started a run, not who re-ran it. Anyone with write access can, for 30 days ([re-running](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)), and it then takes the newest `main`.
>
> - **Code host:** the ruleset, code-owner review and required checks. "No merge" comes from here, but only when the agent isn't using the owner's account. Only the owner may start or re-run a Release.
>
> Rule 9, the workflow guard also fails on:
> - a Release that doesn't check who re-ran it wherever it checks who started it.

> | 1 | The stack's Release checks who re-ran it, in both jobs that check the owner. After upgrading, the owner deletes earlier Release runs, because a re-run uses its old workflow | A fixture without either check fails |

> - The agent is refused a merge, a control-file approval, and a run or re-run of Release, in a project and in the playbook's repository.

### SEC-R2-02 (rule 1, §10)

> - **Switching off** means disconnecting it at the account or revoking the credential, not one thread's toggle. It is checked from that session, any thread messaged meanwhile and a fresh one, and recorded. The **release**, **apply-migration** and **production-incident** skills start and end with the switch. The **status-report** skill shows it as on, off or not checked, with the date.
>
> - After switching off, neither a thread opened before the switch-on nor a fresh one can reach production. Whether a second session gets it while it's on is recorded.

### SEC-R2-03 (rule 1)

> - **Only the owner switches production on**, for one named session and one release, migration or incident. That gives access; each action still needs the owner's go-ahead. An unattended session never has it.
>
> Each AI adapter's README has a table: surface, whether the rules apply, whether the sandbox does, and what holds if not. *Enforced by* `guard:production-switch` (new, playbook: the three skills keep the switch and go-ahead steps), `guard:workflows` (re-runs) and `review`: dated hand checks (§10).

### SRE-02 (rule 5, §8, §10)

> - **It blocks a merge** only once the owner's ruleset requires both this check and code-owner approval of the latest commit, on every path. The opt-in step sets both.
> - **Exception 1, urgent:** a revert naming the pull request it undoes, which the job compares, or a fix naming its incident, shown as the author's claim. It passes as "review owed", with a tracker item due within five working days. Only a review of the merged commit, recorded on the pull request, closes it.
> - **Exception 2, the dependency bot:** only versions in dependency files, action pins and the regenerated bill of materials changed. Every commit is the bot's, except one that changes only that bill, which `guard:sbom` proves. It passes as "the owner's approval is the review".
> - **Both still need the owner's approval, and show in the summary.** The status report lists every open owed review, and any urgent fix merged without a tracker item, whatever the period.
> - **The owner always has a way to merge.** The agent's account opens an urgent fix, so the owner can approve it. GitHub allows no approval of a pull request opened as the owner, so no ruleset can ask for one there. The summary says "no separate approval", and the owner's merge is the only yes (D4). If the job breaks, the owner stops requiring it for a while; the status report says whether it's required.
>
> §8:
> - Every merged high-depth pull request names two reviewers. Rule 5's exceptions are counted apart, with owed reviews past due.
>
> §10:
> - An empty record, and a claimed revert without the owner's approval, can't be merged. One rollback works with the check required.

### SRE-R2-01 (§6, §10)

> - **Rollback: first the owner stops requiring the record check**, which would never report on the rollback and so block it. Then one pull request reverts "Playbook vX.Y.Z" and removes the opted-in files and the new keys, each key with a dated exception. After upgrading again, the owner requires the check again. `core/process/playbook-versions.md` gives the steps. `guard:upgrade` runs the file steps; the ruleset steps are checked by hand.
>
> - An empty record, and a claimed revert without the owner's approval, can't be merged. One rollback works with the check required.
