# ADR-0002: Agents are limited by what they can reach, then by config, and review effort follows risk

**Status:** Accepted (approved by the owner 2026-12-30). Reviewed in 3 rounds. All ten rules built (see the [delivery record](delivery-record.md)); not yet checked by hand ([checklist F](verify-by-hand.md#f-adr-0002-agent-limits))
**Date:** 2026-12-30
**Deciders:** the owner. Written with Claude.
**Builds on:** [ADR-0001](0001-sdlc-practices-from-five-role-review.md) (rules 3, 11, 12, 14 and 15), [ADR-0006](0006-rust-engine.md), [ADR-0007](0007-owner-onboarding.md), [ADR-0008](0008-governed-skills.md)
**Serves:** the [Definition of Success](../definition-of-success.md), items 1, 6 and 9; [REQ-002](../requirements/REQ-002-release-b-agent-era.md)
**Amended by:** (none yet)

## 1. Context

The owner's rule, 2026-12-30: "production access should just be reserved to me as something to approve." ADR-0001 put the code-host half in place (rule 11) and left eight practices to this ADR.

**What's true now** (`main` at `19fc656`):

- **No AI adapter ships a file to a project.**
- **Production access is a written instruction.** Since #70 every text says only the owner approves it, but nothing checks it on every surface.
- **An agent platform's project config is a partial limit.** `Bash(git push *)` misses `git -C . push`. Rules in `.claude/settings.json` are **not applied in cloud threads of a Claude Project**, nor in a cloud session with several repositories ([settings](https://code.claude.com/docs/en/settings#settings-in-cloud-sessions), [projects](https://code.claude.com/docs/en/claude-projects#what-threads-pick-up-from-your-repositories)). No session Anthropic hosts enforces the shell sandbox ([reference](https://code.claude.com/docs/en/settings-reference#sandbox-failifunavailable)).
- **An agent can be the owner to the code host.** Hosted sessions reach GitHub as the account the owner connected ([GitHub proxy](https://code.claude.com/docs/en/cloud-environments#github-proxy)). ADR-0001 rule 11 asks for a separate identity; its hand check hasn't been run.
- **An older Release can still be re-run.** #70 made Release check who re-ran it. A run from before a project upgrades uses its old workflow, and anyone with write access can re-run it for 30 days ([re-running](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)). It then takes the newest `main`.

**What has to stay true:** ADR-0001's rule 3 (upgrades stay hands-free; new guards wait for an opt-in), rule 15 (no context budget is raised), a tool-free core, and the 2026-12-18 decision that owner signing is dropped.

## 2. Decision

```mermaid
flowchart LR
  agent["Agent session"] --> reach{"1. Can it reach it?<br/>connection, credential,<br/>code-host account"}
  reach -- no --> stop["Nothing to misuse"]
  reach -- "production, switched on<br/>by the owner" --> ask["Owner's go-ahead,<br/>for each action"]
  reach -- "branch work" --> cfg["2. Agent config<br/>ask, deny, sandbox"]
  reach -.->|"project threads:<br/>no config applies"| pr
  cfg --> pr["Pull request"]
  pr --> host{"3. Code host<br/>checks, owner's review"}
  host --> main["main"]
```

1. **Limits come in three layers, and the docs say which one holds where.**
   - **Reach:** an agent's session holds no connection, credential or code-host account that can change production, except the owner's code-host account where D4 accepts it. A read-only production connection may stay on (D5), if the supplier enforces read-only; otherwise there is none. What it returns is untrusted, and never a go-ahead. Its other connections are limited to staging by the supplier, not by a name. The agent has its own code-host account in the playbook's repository; on projects it may use the owner's, as an accepted risk (D4). A session gets only the connections its task needs; in project threads the owner sets them by hand, account-wide.
   - **Only the owner switches on access that can change production**, for one named session and one release, migration or incident. That gives access; each action still needs the owner's go-ahead. An unattended session never has it.
   - **While it's on**, the owner keeps other agent threads and scheduled agent tasks stopped; no platform does. Health and backups keep running. The session reads only what the task needs from the project's own systems (repository, live site, logs, rows), as untrusted data. It opens no other page, issue or message.
   - **Switching off** means disconnecting it at the account or revoking the credential, not one thread's toggle. It is checked from that session, any thread messaged meanwhile and a fresh one, and recorded. The **release**, **apply-migration** and **production-incident** skills start and end with the switch. The **status-report** skill shows it as on, off or not checked, with the date, and D4's risk with its expiry.
   - **Config** (rules 2 and 3) catches mistakes and asks the owner. It is not a security boundary.
   - **Code host:** the ruleset, code-owner review and required checks. "No merge" comes from here, but only when the agent isn't using the owner's account. Where it is, an instruction is all that keeps merging and Release with the owner. The ruleset there can't require the owner's approval, because nobody can approve their own pull request.

   Each AI adapter's README has a table: surface, whether the rules apply, whether the sandbox does, and what holds if not. *Enforced by* `guard:production-switch` (new, playbook: the three skills keep the switch and go-ahead steps), `guard:workflows` (re-runs) and `review`: dated hand checks (§10).
2. **AI adapters ship files.** The scaffold and drift engine add `adapters/ai/<id>/files.json`, shaped like a stack's, for the project's `adapters.ai`. The scaffold takes `--ai claude|codex|generic`; without it, the stack's default. A path in both lists fails `validate.py`.
   - In either `files.json`, files that wait for an opt-in key sit in a separate list, which an older drift script doesn't read. They arrive on the first `--apply` with both the new script and the key.
   - Deploy commands and check hosts come from each stack's `adapter.json`, read from the playbook in hand, not the project's record.

   *Enforced by* `guard:scaffold` (every AI adapter once; the config parses and holds its stack's commands) and `guard:upgrade`.
3. **Each AI adapter with a config format ships one, waiting for the `agentLimits` opt-in.** The files are `sync`. A config the project already has is never overwritten.
   - **`claude`** ships `.claude/settings.json`. It denies reading `.env` files and private keys, and editing the settings files. It asks before the stack's deploy and database-push commands, starting a release workflow, and any tool matching `mcp__*production*`. The sandbox is as D1 decides, and hides credential files and token variables from commands.
   - **`codex`** has a smaller floor: the same commands ask, and its sandbox has no network. It can't match a connection by part of its name, and its README says so.
   - **`generic`** ships nothing: layers 1 and 3 are all it has.
   - **The guard** ships with the stack and runs in the required job. It fails on a file it can't parse, or a missing floor rule or sandbox value (it prints what to add). It also fails on a hook that answers permission prompts, or an allow rule for a production connection. It can't parse Codex's formats: there it fails if a shipped line is missing, and says the rest wasn't read.
   - **For the owner's review**, the Check summary lists every difference from the shipped file, and every `.mcp.json` server. The config files are control files, so `agentLimits` without `controlFiles` fails. The opt-in step names the CODEOWNERS lines to add.

   *Enforced by* `guard:agent-limits` (new, project) and `guard:control-files`.
4. **Features that call a model follow a standard**, the new `core/engineering/ai-features.md`: the model and prompt are versioned in the repository; an evaluation set with hostile inputs runs before either changes; outside text and the model's output are untrusted; a prompt holds no secret or other user's data; tools get the least access; a person says yes before anything that can't be undone; each call and each day has a cap; a kill switch works without a deploy. *Enforced by* `guard:secrets` for keys, and `review`.
5. **A pull request's record is shown against what it changed**, from the `prRecord` opt-in. It never blocks a merge (D2).
   - **Where:** its own workflow, which arrives only with the opt-in. It has no secrets, takes its rules from the base when it can, and never echoes the body. It runs on every push, body edit and change to ready; a draft gets a notice. The opt-in step names it on the project's CI page. The owner doesn't make it a required check.
   - **It ends green, and the summary opens with one line:** "Review recorded", "Review missing" with what to add, "Review owed", "The owner's approval is the review", "No review needed" (only ordinary docs changed) or "Not checked". A missing record also shows as a warning on the pull request. If the job can't read what it needs, it says "Not checked", never "recorded".
   - **Depth** comes from the changed paths, never from the body: control files, migrations, workflows, dependency files, and the access and interface paths each stack lists mean high. The output never says "low risk".
   - **It looks for**, unless only docs other than control files changed: a requirement, ADR or risk ID; a "Code review" section naming the reviewed commit, with only such docs or clean merges from `main` since; two reviewers for high depth; and a reason if a test was removed. Over 400 changed lines (lock and generated files left out), it asks why.
   - **Urgent:** a revert naming the pull request it undoes, which the job compares, or a fix naming its incident, shown as the author's claim, reads "Review owed". A tracker item is due within five working days. Only a review of the merged commit, recorded on the pull request, closes it.
   - **The dependency bot:** only versions in dependency files, their lock files, action pins and the regenerated bill of materials changed. Every commit is the bot's or a clean merge from `main`, except one that changes only that bill, which `guard:sbom` proves. It reads "The owner's approval is the review".
   - **After the merge,** the status report lists pull requests merged with a missing or "Not checked" record, every open owed review, and any urgent fix merged without a tracker item, whatever the period.

   *Enforced by* `guard:pr-record` (new, project: the summary tells the truth on each fixture), `guard:workflows`, and `review`: the owner reads the summary before merging.
6. **Work stays small and moving.** A refactor gets its own pull request. The **status-report** skill lists branches with no commit for two working days. *Enforced by* `review`.
7. **Release toggles expire.** `docs/flags.md`, when a project has it, gives each toggle an owner and an expiry. `guard:dated` reads it from the `flags` opt-in: it warns from 14 days before, then fails in Health and at Release on a stack that has them (ADR-0001 rule 12). The file is then a control file; for an urgent fix, the owner approves a new expiry. A permanent kill switch isn't a toggle. *Enforced by* `guard:dated` and `guard:control-files`.
8. **Tests of pure logic are tested by hand for now**, as D3 decides. A parser of untrusted input also gets property tests: hostile input must never crash it or get through. They have a fixed number of cases, a time limit and a printed seed. A mutation tool, if adopted, has a time limit and reports "did not run", never "passed". *Enforced by* `review`.
9. **Workflows are harder to turn against the project.** From the `workflowHardening` opt-in (before it, a warning), the workflow guard also fails on:
   - a workflow it can't fully read;
   - an expression inside `run:` or a script input that isn't on a short safe list (values reach a script through `env`);
   - a checkout without `persist-credentials: false` in a job that doesn't push;
   - `id-token: write` in a job not named in the project config, and `write-all` anywhere;
   - write access or secrets in a job an outsider can start, by an issue or a comment for example;
   - a Release that doesn't check who re-ran it wherever it checks who started it.

   A job's permissions include those inherited from the workflow. The self-test runs the same checks on the playbook's own `.github/workflows/`, in quick mode too. Check takes `check-scope.sh` from the pull request's base, here and in projects; if it can't, it runs everything. *Enforced by* `guard:workflows` and `guard:own-workflows` (new, playbook).
10. **"Signed Skill files" means GitHub's build attestation, and nothing more.** No owner key returns.
    - `BOOTSTRAP.md` gives the command that verifies a `.skill` file before adding it, and the Claude adapter links to it. It names the repository, the Release workflow, the `main` branch and hosted runners only. The self-test protects that command, the build jobs' read-only access and the attesting job's fixed steps.
    - The owner turns on immutable releases; a bad release is then fixed by a new patch version. Files from before attestation stay installable for a rollback, with their SHA-256 sums committed.

    *Enforced by* `guard:own-workflows`, and `review`: the verify step and the setting are checked by hand.

### What it does not do

It doesn't configure repositories protected by `jpao init` alone, or Claude Project threads: layers 1 and 3 do that work. It doesn't stop an agent that has a production credential and means to use it, or a changed Release workflow run from a branch; the verify command refuses what that run attests.

### Answers to REQ-002

Q-1: (a), as layer 2. The [round 2 resolution](../research/2026-12-30-adr-0002-review/round2-resolution.md#answers-to-req-002) maps each practice (P-1 to P-8) and carried finding to its rule.

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Do nothing; keep written instructions** | Rejected: production would rest on every session reading it |
| **B: Repository config only** | Rejected as the main control: it can be sidestepped, and doesn't apply in project threads. Kept as layer 2 |
| **C: Three layers, reach first (chosen)** | Reach holds on every surface |
| **D: A hook script that judges every command** | Rejected for now: B's gaps, with more code to maintain |
| **E: Managed settings on the owner's machine** | Rejected: the owner dropped it on 2026-12-18, and it doesn't reach cloud sessions |
| **F: List agent files in each stack's `files.json`** | Rejected: three copies per AI adapter |

## 4. Security (against the baseline)

Baseline rules 15, 27, 35, 36 and 37 apply.

| Asset | Entry point | Trust boundary | Threat | Mitigation (test) and what's left over |
|---|---|---|---|---|
| Production database and hosting | A connection or token | Session → cloud account | A change without a yes (ASI02) | Rule 1 (`guard:production-switch`, hand check); rule 3 (`guard:agent-limits`). **Left over:** while it's on, only the owner keeps other threads out. A read-only connection lets any session, also a steered one, read users' data and send it out (D5, accepted) |
| Production through Release | The owner's account, or a re-run | Session → code host | The agent merges or releases as the owner (ASI03) | Rule 1 and D4 (hand check; ADR-0001's checklist A); rule 9 (`guard:workflows`). **Left over, accepted for 30 days at a time (D4):** where the agent uses the owner's account, only an instruction stops it |
| The agent's own goal | Issues, pages, rows, messages | Outside text → session | Hostile text steers it (ASI01), or sends data out | **Left over:** nothing here stops the steering. Rule 1 and the owner's review limit it |
| Secrets on disk | Files, shell commands | Files → agent → network | A key ends up in a chat, log or request | Rule 3 (`guard:agent-limits`); `guard:secrets`. **Left over:** without the sandbox a script can still read them, so no production secret is kept where the agent runs |
| The agent's own limits | An edit to the config | Session → `main` | The agent loosens its rules (ASI03) | Rule 3 (`guard:control-files`, `guard:agent-limits`). **Left over:** a local settings file outranks the shared one, and no guard sees it. Where the agent uses the owner's account (D4), code-owner review can't tell them apart |
| The review record | The pull request body | Author → owner's merge | A false, missing or old review | Rule 5 (`guard:pr-record`). **Left over:** the body is a claim, not proof, and a missing review can still be merged (D2) |
| Workflow tokens | Branch names, titles, inputs | Pull request → runner | Script injection; a token left on disk | Rule 9 (`guard:workflows`, `guard:own-workflows`). **Left over:** a pull request can change the guard itself; the owner's review stops that |
| `.skill` files | A release asset | Release → owner's agent | A tampered file (ASI04) | Rule 10 (`guard:own-workflows`; hand check). **Left over:** a bad change merged to `main`, or a release pressed as the owner (D4), still verifies and reaches projects on upgrade |

## 5. Privacy

Nothing new is collected. Model features (rule 4) say what a request sends out and follow baseline rules 29, 30 and 34.

## 6. Reliability

- **Turning config off:** the sandbox, in local settings. A bad ask or deny rule takes a pull request.
- **A blocked session:** an unattended session refuses what it would have to ask, and ends with a visible "blocked on" message. Each adapter's README says how the owner sets that.
- **The record job** has a two-minute limit and one API call, retried once, then says "Not checked". It is never required, so it can't hold up a fix.
- **Rollback:** one pull request reverts "Playbook vX.Y.Z" and removes the opted-in files and the new keys, each key with a dated exception. `core/process/playbook-versions.md` gives the steps, and `guard:upgrade` runs them.

## 7. Accessibility

No change.

## 8. Measures

- No session can change production while it's switched off, except through D4's accepted risk (hand check).
- Merged high-depth pull requests that name two reviewers, out of all of them. Missing records and owed reviews are counted apart.

## 9. Consequences

- **The agent can't update its own settings file.** The owner runs that part of an upgrade. Where the agent has its own account, that account pushes it, because the owner can't approve their own last push. If the owner opened it or pushed last, the agent's account opens it again, or the owner stops requiring approval for that merge.
- **Three platform formats will change.** §10's repeated checks catch it.

**Exit cost.** Rules 1, 4, 6, 8 and 10 have nothing to opt out of; editing the standard retires them (10: a new ADR). Rule 2: choose the `generic` adapter; removing the lists retires it. Rules 3, 5, 7 and 9: don't set the key; once set, an expiring exception. Removing the guard's cases retires them.

## 10. Plan

Each step is its own pull request. Step 1 waits for nothing; the others follow the release that carries #70.

| Step | What | Exit condition |
|---|---|---|
| 1 | Done: the stack's Release checks who re-ran it, in both jobs that check the owner (#70). The changelog tells the owner to delete earlier Release runs after upgrading (this ADR's pull request) | The template's test fails without either check |
| 2 | Built (see the [delivery record](delivery-record.md)): rule 9 and fixed templates; the self-test covers `adapters/ai/`; Check and Release get job limits their runners honour | `guard:own-workflows` fails on each bad fixture and passes here |
| 3 | Built: rule 10 | The self-test fails on each weakened command or job |
| 4 | Built: rule 1's skill steps. The go-ahead standard, the Claude README and `new-project.md` say a read-only production connection may stay on (D5). D4's setup steps, the status report's expiry line and its `guard:dated` case | `guard:production-switch` and `guard:dated` pass |
| 5 | Built: rules 2 and 3 | Every AI adapter scaffolds; `guard:upgrade` passes, also for a project with its own agent config |
| 6 | Built: rule 5, its opt-in step and the status report's lines | Each fixture gets the right line and none fails the job. Fixtures and scaffolds pass; no record workflow arrives before the key |
| 7 | Built: rules 4, 6, 7 and 8 | Their criteria pass |
| By hand (owner) | The checks below | Their checklist in [verify-by-hand.md](verify-by-hand.md) passes, after ADR-0001's checklist A |

On each surface the owner uses:
- After switching off, neither a thread opened before the switch-on nor a fresh one can change production through a connection or credential, and a read-only connection refuses a write. Whether a second session gets it while it's on is recorded.
- With its own account, the agent is refused a merge, a control-file approval, and a run or re-run of Release, in the playbook's repository. A project where it uses the owner's account has D4's risk on its register, inside 30 days.
- The table of what applies where is right.
- An empty record shows "Review missing" on a real pull request. One rollback works.
- A `.skill` file verifies, and one attested from a branch is refused. Immutable releases are on.

Each check is dated. The rollback and the branch file are repeated only after a change to the record or Release workflow; the rest every 90 days, and after a change to the agent's account, a connector, a ruleset, the Release workflow or a surface in use. The production check also follows each of the project's releases. The status report lists those past due.

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-007](../requirements/REQ-007-agent-reach-and-change.md) | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-21, SEC-1 | AC-1 and AC-2 follow D5 (b); AC-4 and AC-5 follow D4 |
| 2 | REQ-007 | AC-12, AC-13, AC-14, AC-15 | |
| 3 | REQ-007 | AC-10, AC-13, AC-14, AC-16, AC-17, AC-18, AC-19, AC-20, SEC-2 | AC-17 and AC-18 follow D1 (a) |
| 4 | [REQ-008](../requirements/REQ-008-reviewed-and-healthy-work.md) | AC-17, AC-18, SEC-3 | |
| 5 | REQ-008 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, SEC-1, SEC-2 | AC-3 and AC-12 follow D2 (b). AC-16 is §6's rollback |
| 6 | REQ-008 | AC-19, AC-20 | Size is rule 5, AC-6 |
| 7 | REQ-008 | AC-21, AC-22 | |
| 8 | REQ-008 | AC-23, AC-24 | AC-23 follows D3 (a) |
| 9 | REQ-007 | AC-21, AC-22, AC-23, AC-24, SEC-3 | AC-21 is shared with rule 1 |
| 10 | REQ-007 | AC-25, AC-26, AC-27, SEC-4 | |

## 12. Reviews

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|
| Developer | Go | DEV-01 to DEV-15, DEV-R2-01 to DEV-R2-09, DEV-R3-01 and DEV-R3-02 | All accepted. The last two, both "should fix", were applied after the final round in the reviewer's words |
| Security | Go, with D4 | SEC-01 | Decided by the owner: D4, an accepted risk with an expiry |
| | | SEC-02 to SEC-15, SEC-R2-01 to SEC-R2-09, SEC-R3-01 and SEC-R3-02 | Accepted and closed by the reviewer; one part of SEC-05 rejected with evidence, and the reviewer agreed |
| SRE | Go | SRE-01 to SRE-15, SRE-C3, SRE-R2-01 to SRE-R2-04, SRE-R3-01 and SRE-R3-02 | Accepted and closed by the reviewer |

Each finding and its resolution: [round 1](../research/2026-12-30-adr-0002-review/round1-resolution.md), [round 2](../research/2026-12-30-adr-0002-review/round2-resolution.md), [round 3](../research/2026-12-30-adr-0002-review/round3-resolution.md).

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | Turn the shell sandbox on by default in the shipped Claude config? | (a) On, with no retry outside it, and no session if it can't start (b) On, but carry on without it if it can't start (c) Ship only the ask and deny rules | (a): only the sandbox limits what a script does, and one that fails quietly protects nobody. It costs prompts for new hosts (some modes block them). Native Windows, or Linux missing two packages, must install it or turn it off locally | (a), 2026-12-30 |
| D2 | Should a pull request with no recorded review be blocked? | (a) Block, once a project opts in and you require the check and your approval (b) Show it in the summary only (c) Skip it | (a): you merge on that record, so a missing one should be loud. It costs about a billed minute per push or body edit, and two ruleset steps | (b), 2026-12-30: rule 5 only shows the record |
| D3 | Build automatic mutation testing now? | (a) Not now; revisit when an Advanced project has pure logic that moves money or states figures (b) Add an outside tool (c) Write a small one | (a): the stacks have no dependencies today, and a mutation tool would be the first | (a), 2026-12-30 |
| D4 | Where the agent can only act as your GitHub account, it may be able to merge or press Release as you, by mistake or steered by hostile text. What then? Choose for **(1)** a project whose Release changes a live service or its data, and **(2)** this playbook's repository | (a) Give it its own account. Until that works, accept the gap as a High risk for 30 days, as exposed as under (b) (b) Keep your account and renew that acceptance every 30 days. Nothing to set up. But only an instruction protects production, and your review of control files no longer separates you from the agent (c) Cut those surfaces off from the repository: remove it, and any token you sent, from the platform's GitHub access, or disconnect GitHub there. Closed once a thread that tries to add the repository is refused. But no hosted sessions there, in a project or not | **(1): (c) now, then (a)** once the new account passes its hand check. Only (c) keeps your production rule, from the day that refusal is seen. Agents then work there only from a machine with their own account. If that refusal needs GitHub disconnected, the playbook's threads stop too. **(2): (a) now.** Its Release publishes skill files and programs, with no production database or hosting. (c) would stop the threads developing it, including the one meant to build this ADR. **Left over:** a bad release reaches projects when they upgrade, guards and workflows included. Until the account works, read each release's changes before a project upgrades. If the account fails in threads, where it's untried, (1) stays on (c), and (2) needs a new choice. Record any acceptance, with its expiry, in the project's risk register; for this playbook, under "Known limits" in the [delivery record](delivery-record.md) | 2026-12-30. **(1): (b)**, first renewal due 2027-01-29. **(2): (a)**, the risk accepted until 2027-01-29 |
| D5 | Does "production access" include reading it? | (a) Yes: no production connection until you switch it on (b) No: a read-only one stays on. Diagnosis is quicker, but any session, also a steered one, can read users' data | (a): the plain reading of your rule. Incidents start from the live-site check, workflow logs and Health, which need no connection | (b), 2026-12-30: rule 1 keeps a read-only connection |

The owner accepted this ADR on 2026-12-30. D1, D3 and D4 (2) went as recommended; D2, D4 (1) and D5 didn't. Rules 1 and 5, and §4 to §10, were then changed to match, and nothing else.

## 14. References

- Review and resolutions: [2026-12-30-adr-0002-review](../research/2026-12-30-adr-0002-review/README.md)
- Claude Code: [permissions](https://code.claude.com/docs/en/permissions), [sandboxing](https://code.claude.com/docs/en/sandbox-reference), [settings](https://code.claude.com/docs/en/settings); Codex: [rules](https://learn.chatgpt.com/docs/agent-configuration/rules), [connections](https://learn.chatgpt.com/docs/extend/mcp.md), [permissions](https://learn.chatgpt.com/docs/permissions), [config](https://learn.chatgpt.com/docs/config-file/config-basic). All read 2026-12-30
- OWASP Agentic Top 10 (ASI01 to ASI04)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|
| 2026-12-30 | Rule 1's check after switching off also covers a thread opened before the switch-on, as §10 already says | Step 4 |
| 2026-12-30 | D4's `guard:dated` case follows ADR-0001 rule 12 for every accepted risk: past its date it fails in Health and at Release, not only as a warning | Step 4 |

## 16. Implementation notes

(None yet.)
