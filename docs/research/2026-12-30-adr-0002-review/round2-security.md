# Security review, round 2: ADR-0002, agent limits in code (branch `claude/adr-0002-agent-limits`, commit `cc6b46b`)

A fresh session in the security role. It didn't write the ADR or the round 1 report. Nothing live was touched and no connector was called. Each finding says how it is known: **ran**, **read** or **inferred**. Vendor pages were read 2026-12-30; some came back as summaries or stored copies from earlier in the quarter.

## Verdict: go, with conditions

Draft v2 fixes most of round 1, and the three-layer shape still holds. Three gaps block it. Each needs a sentence or two in the ADR, and one also needs a small template fix.

- An agent with its own account can re-run an old Release and publish newer code (SEC-R2-01). This defeats D4's recommended option.
- The check that production is off can pass while an open thread still has it (SEC-R2-02).
- Rule 1 makes switching the connection on the approval. The playbook says holding access isn't approval (SEC-R2-03).

SEC-01 also stays open until the owner decides D4, and D4 needs three facts added first.

## 1. Round 1 findings

| ID | Now | Evidence |
|---|---|---|
| SEC-01 | **Still open**, as D4 | Rule 1 counts the code-host account as reach (ADR:47), §4 has a row (ADR:132), and the hand check covers merge, control-file approval and Release (ADR:193). D4 isn't complete yet: see section 2 |
| SEC-02 | Closed | Staging is limited by the supplier, not by name. One session, others stopped, off again, checked every release (ADR:47-49, 193). Plan step 2 corrects both documents. We missed one part in round 1: SEC-R2-02 |
| SEC-03 | Closed | Wrong sandbox values, answering hooks and missing rules fail; the settings files can't be edited; the local file is stated as left over (ADR:56, 59, 135, 209). The summary mechanism is acceptable: see section 3. What it lists needs a definition: SEC-R2-06 |
| SEC-04 | Closed | Rule 9 covers unreadable files, `write-all`, script inputs and jobs an outsider can start (ADR:75-80). I re-ran the three bad workflows: today's guard still passes all of them, so the rule is needed. One related gap: SEC-R2-07 |
| SEC-05 | Closed | The command names the repository, workflow, `main` and hosted runners, the self-test protects it, and a branch build is tried by hand (ADR:84-85, 193). Dropping the environment is right: see section 3 |
| SEC-06 | Closed | §4 has the row and says nothing here stops the steering (ADR:133) |
| SEC-07 | Closed | Credential files and token variables are hidden, and what's left over is stated (ADR:56, 134). The documentation confirms a project file may set these denials |
| SEC-08 | Closed | Reviewed commit, access paths, never "low risk", body not echoed, removed tests, required check (ADR:65-69) |
| SEC-09 | Closed | The adapter declares control files, and the guard runs in the required job (ADR:59-60). `.mcp.json` is named only in the resolution: SEC-R2-06 |
| SEC-10 | Closed | SHA-256 sums for older files are committed (ADR:87) |
| SEC-11 | Closed | Rule 4 has all three lines and hostile inputs (ADR:63) |
| SEC-12 | Closed | The mapping table (ADR:97-112) |
| SEC-13 | Closed | Codex has its own floor and says what it can't match (ADR:57) |
| SEC-14 | Closed | The base's `check-scope.sh` is used in projects too (ADR:82) |
| SEC-15 | Closed | All new cases wait for `workflowHardening` (ADR:75) |
| Section E, five claims | Closed | Each wrong claim is gone or corrected (ADR:51, 127, 135, 164) |

## 2. Does D4 state the risk fairly?

**Mostly.** It says the agent may merge or press Release as the owner. It says (b) leaves only an instruction. It admits (a) is untried in project threads, and it offers a real "closed now" option. The choice of options is sound.

It leaves out three facts that could change the answer:

1. **During (a)'s first 30 days, the exposure is the same as (b).** (a) reads as the safe choice, but until the account works only an instruction protects production. (c) is the only option that closes it now. The owner could also pick (c) until (a) works, and D4 doesn't say so.
2. **How it goes wrong.** Hostile text in an issue or page could steer the agent into it. It isn't only a mistake by the agent.
3. **What else (b) loses.** With one account, code-owner review can't separate the agent from the owner. So the control-file protection in rules 3, 5 and 7 stops working as an approval too.

**Condition for SEC-01:** add those three facts, in one sentence each. Also say where the acceptance is recorded for the playbook's own repository, which has no `docs/security/risk-register.md` (**read**). SEC-01 closes when the owner decides.

## 3. The mechanisms that differ from round 1

- **SEC-02, other sessions stopped: acceptable.** Connectors belong to the account, so the test we asked for would probably fail (**read**, [projects](https://code.claude.com/docs/en/claude-projects#get-skills-plugins-connectors-and-tools-into-threads)). Nothing technical stops another session. The owner does it by hand, and the ADR should say that. Switching off is the weak part: SEC-R2-02.
- **SEC-03, a summary instead of a second list: acceptable.** The resolver is right. A second list approved by the same person in the same pull request adds no barrier. This holds only while the config is a control file and the agent has its own account.
- **SEC-05, no environment: agreed.** Someone who can change the workflow on a branch can delete the `environment:` line in the same commit. The attesting job uses no environment secret (`.github/workflows/release.yml:144-172`, **read**), so nothing would stop it. The branch pin is checked by the person verifying, outside the attacker's reach. The installed GitHub CLI lists all three flags (**ran** `gh attestation verify --help`). No real file was verified. The pin has one limit: SEC-R2-09.

## 4. New findings

### Blocking

1. **SEC-R2-01: Re-running an old Release gets past the owner check (rule 1, D4 option (a)).** Missed in round 1.
   - The stack's Release checks only `github.actor` (`adapters/stack/cloudflare-supabase/templates/github/workflows/release.yml:57-62` and `:155-157`). `triggering_actor` appears nowhere in that file (**ran** a search).
   - On a re-run, `github.actor` is still the person who started the first run ([contexts](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts)). Anyone with write access can re-run for 30 days, with the first person's privileges ([re-running](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)) (**read**).
   - The new-project steps give the agent's account write access (`skills/new-project.md:52` in the same adapter).
   - With no commit named, the job takes the newest `main`, not the commit first released. I extracted both steps and ran them on a throwaway repository. The owner check passed with a different triggering account, and the step picked a newer commit that had never been released (**ran**).
   - The staging proof isn't a barrier: the smoke workflow can be started from `main` by hand, and its success is what Release looks for (**read**; the full chain is **inferred**, not run on the code host).
   - The other checks still apply: matching databases, the risk register and dated guards. The code must already be on `main`.
   - The playbook's own Release checks both accounts, in all three jobs. The template was left behind.

   **Condition:** rule 1 says a re-run counts as starting a Release. Plan step 1 adds the `triggering_actor` check to both places in the template, and `guard:workflows` fails without it. **Test:** a fixture without the check fails. By hand, the agent's account re-runs an owner-started Release and is refused.

2. **SEC-R2-02: "Checked from a fresh session" can say off while an open thread still has production (rule 1).** We asked for this check in round 1, and it isn't enough.
   - The documentation says turning a connector off in a thread "removes it from that thread" and saves the default for new threads and chats. It says nothing about other threads already open. An open thread also picks up an added connector after its next message (**read**, same projects page).
   - So a thread that was idle, then messaged while production was on, may keep it. A fresh session starts from the new default and looks clean (**inferred**).

   **Condition:** switching off means disconnecting production at the account, or revoking its credential at the supplier, not using one thread's toggle. The check covers the session that had it, any thread messaged in the meantime, and a fresh one. **Test:** the hand check includes a thread that was open before the switch-on.

3. **SEC-R2-03: Switching production on replaces the go-ahead for each action (rule 1).** v2 introduced this.
   - ADR:48 says switching on "is the owner's approval" for a release, migration or incident.
   - The go-ahead standard asks for an explicit go-ahead "for that action" (`core/process/roles-and-go-aheads.md:36`). The **production-incident** skill wants a yes for "one action on one target" and says "Holding the credential isn't approval" (step 2) (**read**).
   - During an incident, one switch would approve every change that follows. Rule 3's ask rules don't fill the gap, because they don't apply in project threads.
   - This weakens a security rule with no owner decision, which the **adr-review** skill forbids (step 5).

   **Condition:** say that switching on gives access and doesn't replace the go-ahead each action needs. **Test:** `guard:production-switch` checks that the three skills keep their go-ahead step beside the switch.

### Not blocking

4. **SEC-R2-04: Two promises in rule 1 are stronger than the platform allows.** Should fix.
   - The production session "reads no outside content" (ADR:48). An incident or migration reads logs and database rows, and §4 itself lists database rows as hostile text (ADR:133).
   - "A session gets only the connections its task needs" (ADR:47). Project threads get the account's connectors by default (**read**).

   **Fix:** say "opens no web page, issue or message, and treats rows and logs as untrusted". Say that in project threads the owner limits connections by hand, for the whole account.

5. **SEC-R2-05: Rule 1 conflicts with D5 (a).** Should fix. Where a supplier can't separate staging from production, rule 1 lets the everyday connection stay if it "can't write" (ADR:47). It can still read production, and D5 (a) forbids that (**read**). **Fix:** add "and if D5 is (a), it isn't connected at all".

6. **SEC-R2-06: "Any other entry that widens access" is undefined (rule 3).** Should fix. A list of known bad entries will miss some.
   - `enabledPlugins` can be set in a project file, and a mod can approve a call that matches an ask rule ([settings reference](https://code.claude.com/docs/en/settings-reference#permissions-ask)). The guard looks only for hooks.
   - `.mcp.json` is a separate file, and servers in it run outside the sandbox. The ADR never names it.
   - `agentLimits` without `controlFiles` leaves the config with no owner review. Only the resolution says this must fail.

   **Fix:** the summary lists every difference from the shipped file, and any `.mcp.json` server. Setting `agentLimits` without `controlFiles` fails. Move both from the resolution into rule 3.

7. **SEC-R2-07: Rule 9 doesn't mention permissions granted at the top of a workflow.** Should fix. A pull-request workflow with `contents: read`, `id-token: write` and `actions: write` at the top passes every per-file test today (**ran**). Rule 9 speaks of a permission "in a job". **Fix:** say "a job's effective permissions, including those it inherits", and add this workflow as a fixture.

8. **SEC-R2-08: The record check's exceptions rest on easy claims (rule 5).** Should fix.
   - The bot is "known by its author". An agent with write access may be able to push to the bot's branch, and the pull request's author stays the bot. A changed action pin or lock file would then pass with no review recorded (**inferred**).
   - "Incident fix" comes from the body, so any change can claim it.

   The owner's approval still stands behind both, so this isn't blocking. **Fix:** every commit must be the bot's own. A revert is compared with what it undoes. The output says an incident fix is the author's claim.

9. **SEC-R2-09: The attestation shows where a file was built, not that anyone reviewed it (rule 10).** Should fix.
   - The `main` pin is worth only as much as the protection on the playbook's own `main`. That repository has no CODEOWNERS file (**read**). I didn't check its ruleset.
   - An agent acting as the owner could merge and release, and the result would verify. "And nothing more" hints at this, but §4 doesn't say it.

   **Fix:** add to the `.skill` row: "**Left over:** a bad change merged to `main` verifies". Run the merge and Release refusals on the playbook's repository too.

## 5. Does the ADR claim more than a layer gives?

Mostly not. The config is never called a boundary, the hosted-session limits match the documentation, and §4 states what's left over. The exceptions:

| Claim | Problem |
|---|---|
| Switching on is the approval, for one session (ADR:48) | SEC-R2-03; "one session" is kept by the owner, not by the platform |
| Off is "checked from a fresh session" (ADR:49) | SEC-R2-02 |
| Reads no outside content (ADR:48) | SEC-R2-04 |
| The diagram sends production work to "Owner answers" | True only where ask rules apply and the name matches. In project threads nothing asks |
| Rule 9's title, "Workflows can't be turned against the project" | The guard runs from the pull request's own copy, so a pull request can change it. The owner's review is what stops that. "Are harder to turn" is accurate |

**Checked and correct:** project threads ignore permission rules and hooks; a session with several repositories ignores them too; `failIfUnavailable` isn't enforced in hosted sessions; sandbox keys work from a shared project file; ask rules prompt even in `bypassPermissions`; the database supplier can limit a connection to one project; immutable releases lock assets and tag. The immutable releases page doesn't say whether earlier releases are covered.

## 6. What could be cut

None of these removes a rule, a test or an owner decision.

| Text | Why it can go |
|---|---|
| The diagram (ADR:34-44) | It repeats rule 1, and one arrow misleads |
| "Answers to REQ-002" (ADR:97-112) | REQ-002 AC-2 accepts a resolution table. Move it to the review folder and leave a link |
| §1, the "Already built" bullet (ADR:21) | Rules 5 and 10 and the REQ-002 table say it |
| §3, the reasons for B and D | §1 already says config isn't applied in project threads |
| "What it does not do", second bullet (ADR:94) | §4's hostile-text row says it. Keep "it doesn't stop an agent that has a production credential" there |
| §6, "An incident" (ADR:148) | D5 says it |
| §8, the second measure (ADR:159) | It is plan step 3's exit condition |
| §9, "Naming matters" (ADR:166) | Rule 1 says "not by its name" |
| §9, "More prompts" first sentence | D1 states the cost. Keep the line on shipped hosts |
| §9's exit table, rows 1, 4, 6, 8 and 10 | One sentence: "Rules 1, 4, 6, 8 and 10 have nothing to opt out of" |

## 7. What's good and should stay

- Reach first, and the plain statement of where config stops.
- The code-host account counted as reach.
- Failing on a workflow the guard can't fully read.
- The verify command guarded by the self-test, with a hand check that a branch build is refused.
- "Not checked" as its own state in the status report.

## Not checked

- A re-run on the real code host, or whether a hosted session's token may re-run or start a workflow.
- What an already open thread keeps after a connector is switched off elsewhere.
- The playbook repository's own ruleset.
- The Python workflow guard, and Codex's documentation, which I didn't re-read.
