# ADR-0002: Agents are limited by what they can reach, then by config, and review effort follows risk

**Status:** Proposed
**Date:** 2026-12-30
**Deciders:** the owner. Written with Claude.
**Builds on:** [ADR-0001](../../adr/0001-sdlc-practices-from-five-role-review.md) (rules 3, 11, 12, 14 and 15), [ADR-0006](../../adr/0006-rust-engine.md), [ADR-0007](../../adr/0007-owner-onboarding.md), [ADR-0008](../../adr/0008-governed-skills.md)
**Serves:** the [Definition of Success](../../definition-of-success.md), items 1, 6 and 9; [REQ-002](../../requirements/REQ-002-release-b-agent-era.md)
**Amended by:** (none yet; dated rows in §15)

## 1. Context

The owner's rule, 2026-12-30: "production access should just be reserved to me as something to approve." ADR-0001 put the code-host half of agent limits in place (rule 11) and left the rest, eight practices, to this ADR.

**What's true now** (`main` at `51a743e`):

- **No AI adapter ships a file to a project.** `adapters/ai/*` holds only guides. `scaffold.mjs` and `playbook-drift.mjs` read one list, the stack's `files.json`.
- **Production access is a written instruction.** Pull request #70, open today, tells the owner to switch it on only for a release. Nothing checks it, and the Claude adapter's README still recommends connecting the database and hosting accounts.
- **An agent platform's project config doesn't apply everywhere.** A repository's `.claude/settings.json` rules work in a terminal, the desktop app and a cloud session started with one repository. They are **not applied in cloud threads of a Claude Project**, nor in a cloud session with several repositories ([settings](https://code.claude.com/docs/en/settings#settings-in-cloud-sessions), [projects](https://code.claude.com/docs/en/claude-projects#what-threads-pick-up-from-your-repositories)). The shell sandbox isn't enforced in any session Anthropic hosts ([reference](https://code.claude.com/docs/en/settings-reference#sandbox-failifunavailable)). This playbook is developed in such threads.
- **An agent can be the owner to the code host.** In hosted sessions, requests to GitHub carry the account the owner connected ([GitHub proxy](https://code.claude.com/docs/en/cloud-environments#github-proxy)). Release accepts any run the owner's account starts from `main` with the word typed. ADR-0001 rule 11 asks for a separate identity; its hand check hasn't been run.
- **Command rules aren't a wall.** `Bash(git push *)` misses `git -C . push`, and the documentation calls neither command rules nor the sandbox a security boundary. Codex calls its rules experimental, and loads a project's config only once the user trusts it.
- **Parts of Release B are already built.** Skill files and `jpao` are built in a read-only job and attested in a separate one (`.github/workflows/release.yml`). The **code-review** skill has the review-depth table (ADR-0008).
- **Still missing:**
  - the workflow guard doesn't look for untrusted expressions inside `run:` or `id-token: write`, and checks kept checkout credentials in one job only. It passes `write-all` and files it can't parse (reproduced in round 1);
  - nothing checks the playbook's own workflows, and Check runs the pull request's own copy of `check-scope.sh`;
  - no standard covers a feature that calls a model;
  - nothing notices a pull request with no review recorded, or a release toggle left behind.

**What has to stay true:** ADR-0001's rule 3 (upgrades stay hands-free; new guards wait for an opt-in), rule 15 (no context budget is raised), a tool-free core, and the 2026-12-18 decision that owner signing is dropped.

## 2. Decision

**How the parts interact:**

```mermaid
flowchart LR
  agent["Agent session"] --> reach{"1. Can it reach it?<br/>connection, credential,<br/>code-host account"}
  reach -- no --> stop["Nothing to misuse"]
  reach -- yes --> cfg{"2. Agent config<br/>ask, deny, sandbox"}
  cfg -- "production, switched on<br/>for one session" --> owner["Owner answers"]
  cfg -- "branch work" --> pr["Pull request"]
  pr --> host{"3. Code host<br/>checks, owner's review"}
  host --> main["main"]
  cfg -.->|"not applied in<br/>project threads"| pr
```

1. **Limits come in three layers, and the docs say which one holds where.**
   - **Reach:** an agent's session holds no connection, credential or code-host account that can change production (D5: or read it). The agent has its own code-host account (ADR-0001 rule 11; D4 until then). Its everyday connection is limited to staging by the supplier, not by its name; where the supplier can't separate the two, it can't write at all. A session gets only the connections its task needs.
   - **Switching production on is the owner's approval**, for one named session and one release, migration or incident. Meanwhile no other thread or scheduled task runs, and that session reads no outside content. An unattended session never has it.
   - **Switching it off is part of the work.** The **release**, **apply-migration** and **production-incident** skills start with what to switch on and end with switching it off, checked from a fresh session and recorded. The **status-report** skill shows production access as on, off or not checked, with the date.
   - **Config:** the platform's own rules, shipped by its adapter (rules 2 and 3). They catch mistakes and ask the owner. They are not a security boundary, and the docs never call them one.
   - **Code host:** the ruleset, code-owner review and required checks. "No merge" comes from here, on every surface, but only when the agent isn't using the owner's account.

   Each AI adapter's README has a table: surface, whether the ask and deny rules apply, whether the sandbox does, and what holds if not. *Enforced by* `guard:production-switch` (new, playbook: the three skills have both steps) and `review`: dated hand checks (§10).
2. **AI adapters ship files.** `adapters/ai/<id>/files.json` has the same shape as a stack's. The shared scaffold and drift engine add the list for the project's `adapters.ai`. The scaffold takes `--ai claude|codex|generic`; without it, the stack's default. A path in both lists fails `validate.py`. An entry can wait for an opt-in key, so an older project gets the new drift script on its first `--apply` and the AI files on a second, after opting in. *Enforced by* `guard:scaffold` (every AI adapter scaffolded once) and `guard:upgrade`.
3. **Each AI adapter with a config format ships one, waiting for the `agentLimits` opt-in.** The files are `sync`. A config the project already has is never overwritten.
   - **`claude`** ships `.claude/settings.json`. It denies reading `.env` files and private keys, and editing the settings files. It asks before the stack's deploy and database-push commands, starting a release workflow, and any tool matching `mcp__*production*`. The sandbox is as D1 decides, and hides credential files and token variables from commands.
   - **`codex`** has a smaller floor: the same commands ask, and its sandbox has no network. It can't match a connection by part of its name, and its README says so.
   - **`generic`** ships nothing: its README says layers 1 and 3 are all it has.
   - **The guard** ships with the stack and runs in the required job. It fails on a file it can't parse, a missing floor rule or sandbox value (it prints what to add), a hook that answers permission prompts, or an allow rule for a production connection. Any other entry that widens access is listed in the Check summary for the owner's review.
   - **The config files are control files**, declared by the AI adapter, once `agentLimits` and `controlFiles` are both on. The opt-in step names the CODEOWNERS lines to add.

   *Enforced by* `guard:agent-limits` (new, project) and `guard:control-files`.
4. **Features that call a model follow a standard**, the new `core/engineering/ai-features.md`: the model and prompt are versioned in the repository; an evaluation set, hostile inputs included, runs before either changes; text from users or pages and the model's output are both untrusted; a prompt holds no secret and no other user's data; tools get the least access; a person says yes before anything that can't be undone; each call and each day has a cap; a kill switch works without a deploy. *Enforced by* `guard:secrets` for keys, and `review`.
5. **A pull request's record is checked against what it changed**, from the `prRecord` opt-in, as D2 decides.
   - **Where:** its own workflow, apart from Check, with no secrets, on every push, body edit and change to ready. It always starts and reports; on a draft, or before the opt-in, it passes with a notice. It blocks a merge only once the owner makes it a required check, a step of the opt-in.
   - **Depth** comes from the changed paths, never from the body: control files, migrations, workflows, dependency files, and the access and interface paths each stack lists mean high. The output never says "low risk".
   - **It wants**, unless only docs changed: a requirement, ADR or risk ID; a "Code review" section naming the reviewed commit, with only docs changed since; two reviewers for high depth; and a reason if a test was removed. Over 400 changed lines (lock files and generated files left out), it warns unless the body says why.
   - **Two exceptions, shown loudly:** a revert or incident fix that names what it undoes passes with "review owed", which the status report lists until done. A dependency bot's pull request, known by its author and changing only dependency files and action pins, passes as "the owner's approval is the review".
   - The body is read from the API as data and never echoed. It is the author's statement, not proof.

   *Enforced by* `guard:pr-record` (new, project) and `guard:workflows`.
6. **Work stays small and moving.** A refactor gets its own pull request. The **status-report** skill lists branches with no commit for two working days. *Enforced by* `review`.
7. **Release toggles expire.** `docs/flags.md`, when a project has it, gives each toggle an owner and an expiry. `guard:dated` reads it from the `flags` opt-in: it warns from 14 days before, then fails in Health and at Release on a stack that has them (ADR-0001 rule 12). The file is then a control file: a new expiry, approved by the owner, is the way past an expired toggle for an urgent fix. A permanent kill switch isn't a toggle. *Enforced by* `guard:dated` and `guard:control-files`.
8. **Tests of pure logic are tested by hand for now**, as D3 decides. **test-generation** already records one mutation per guard test. A parser of untrusted input also gets property tests: hostile input that must never crash it or get through, with a fixed number of cases, a time limit and a printed seed. A mutation tool, if one is adopted, has a time limit and reports "did not run", never "passed". *Enforced by* `review`.
9. **Workflows can't be turned against the project.** From the `workflowHardening` opt-in (before it, a warning), the workflow guard also fails on:
   - a workflow it can't fully read;
   - an expression inside `run:` or a script input that isn't on a short safe list (values reach a script through `env`);
   - a checkout without `persist-credentials: false` in a job that doesn't push;
   - `id-token: write` in a job not named in the project config, and `write-all` anywhere;
   - write access or secrets in a job an outsider can start, by an issue or a comment for example.

   The self-test runs the same checks on the playbook's own `.github/workflows/`, in quick mode too. Check takes `check-scope.sh` from the pull request's base, here and in projects; if it can't, it runs everything. *Enforced by* `guard:workflows` and `guard:own-workflows` (new, playbook).
10. **"Signed Skill files" means GitHub's build attestation, and nothing more.** No owner key returns.
    - `BOOTSTRAP.md` gives the command that verifies a `.skill` file before adding it, and the Claude adapter links to it. Like the `jpao` command there, it names the repository, the Release workflow, the `main` branch and hosted runners only.
    - The self-test fails if the command loses one of those, a Release build job gains a write permission, or the attesting job checks out code or runs an unlisted step.
    - The owner turns on immutable releases. A bad release is then fixed by a new patch version.
    - Files from before attestation stay installable, so a rollback to them isn't blocked. Their SHA-256 sums are committed.

    *Enforced by* `guard:own-workflows`, and `review`: the verify step and the setting are checked by hand.

### What it does not do

- It doesn't configure repositories protected by `jpao init` alone, or Claude Project threads: layers 1 and 3 do that work.
- It doesn't stop an agent that has a production credential and means to use it, or stop hostile text from steering one. Layers 1 and 3 limit the damage.
- It doesn't stop someone who can push from running a changed Release workflow on a branch. The verify command refuses what that run attests.

### Answers to REQ-002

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

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Do nothing; keep written instructions** | Rejected: "a prompt is a suggestion; code is a rule", and the owner's production rule would rest on every session reading it |
| **B: Repository config only** (REQ-002's draft answer to Q-1) | Rejected as the main control: it isn't applied in project threads and can be sidestepped. Kept as layer 2 |
| **C: Three layers, reach first (chosen)** | Reach holds on every surface, and the ADR says plainly where each layer stops |
| **D: A hook script that judges every command** | Rejected for now: more code to maintain, and it isn't run in project threads either |
| **E: Managed settings on the owner's machine** | Rejected: the owner dropped the managed model on 2026-12-18, and a device file doesn't reach cloud sessions |
| **F: List agent files in each stack's `files.json`** | Rejected: three copies per AI adapter, and a Codex project would get Claude's config |

## 4. Security (against the baseline)

Baseline rules 15, 27, 35, 36 and 37 apply. What ships adds no host, secret or public access. Switching production on does add access for a while; rule 1 bounds it.

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| Production database and hosting | A connection or token in the agent's session | Agent session → cloud account | The agent changes production without a yes, by mistake (ASI02) | Rule 1: not connected, or on for one session (hand check, `guard:production-switch`); rule 3: asks (`guard:agent-limits`) |
| Production through Release | The owner's code-host account, used by an agent | Agent session → code host | The agent merges or presses Release as the owner (ASI03) | Rule 1: its own account (hand check; ADR-0001's checklist A); D4 |
| The agent's own goal | Issues, web pages, database rows, connector messages | Outside text → agent session | Hostile text steers the agent (ASI01), or sends data out through a connector | Nothing here stops the steering. Rule 1 and the owner's review limit the damage |
| Secrets on disk | File reads, shell commands | Project files → agent, then network | A key ends up in a chat, a log or a request | Rule 3 (`guard:agent-limits`); `guard:secrets`. **Left over:** without the sandbox a script can still read them, so no production secret is kept where the agent runs |
| The agent's own limits | A pull request that edits the config | Agent session → `main` | The agent loosens its rules (ASI03) | Control file with code-owner review (`guard:control-files`); the floor (`guard:agent-limits`). **Left over:** a local settings file outranks the shared one, and no guard sees it |
| The review record | The pull request body | Author → owner's decision to merge | A false, missing or out-of-date review | Rule 5: depth from paths, the reviewed commit (`guard:pr-record`); the body is treated as a claim |
| Workflow tokens | Branch names, titles and inputs in scripts | Pull request → runner | Script injection; a token left on disk | Rule 9 (`guard:workflows`, `guard:own-workflows`) |
| `.skill` files | A release asset | Release → owner's agent | A swapped or tampered file (ASI04) | Rule 10: the verify command, pinned to `main` (`guard:own-workflows`); immutable releases, sums for older files (hand check) |

## 5. Privacy

Nothing new is collected. Model features (rule 4) say what a request sends out and follow baseline rules 29, 30 and 34.

## 6. Reliability

- **Turning the config off:** a person can turn the sandbox off in local settings on their own machine. A bad ask or deny rule takes a pull request.
- **A blocked session:** an unattended session refuses what it would have to ask, and ends with a visible "blocked on" message. Each adapter's README says how the owner sets that; the shipped file can't.
- **An incident:** triage uses the live-site check, workflow logs and Health. The owner then switches on what the fix needs.
- **The record job:** a two-minute limit; one API call, retried once, and a checkout for the paths. If the call still fails, the job fails.
- **Rollback:** revert the "Playbook vX.Y.Z" pull request. The older guard doesn't know the new keys, so a project that has opted in also removes them, each with a dated exception, removes the AI config, and stops requiring the record check. `core/process/playbook-versions.md` gives the steps, and `guard:upgrade` runs them.

## 7. Accessibility

No change.

## 8. Measures

- No fresh session on any surface the owner uses can change production (hand check, repeated after every release).
- `guard:agent-limits` passes on every scaffold with an AI adapter that has a config.
- Every merged high-depth pull request names two reviewers, or shows one of rule 5's exceptions.

## 9. Consequences

- **More prompts at first.** In a mode that asks, the sandbox prompts for each new host; other modes let a classifier decide, or block it. Each stack ships the hosts its own check needs.
- **The agent can't update its own settings file.** The owner runs that part of an upgrade.
- **Naming matters in layer 2 only.** A connection without `production` in its name isn't caught there, so rule 1 doesn't rely on names.
- **The record job costs about a billed minute per run.** A busy pull request can cost 20. Upgraded projects pay it before opting in.
- **Three platform formats will change under us.** Each adapter's README dates what was read, and the **skill-review** cycle covers the drift.

**Exit cost of each rule:**

| Rule | A project opts out by | The playbook retires it by |
|---|---|---|
| 1, 4, 6, 8 | Nothing to opt out of (review) | Editing the standard or README |
| 2 | `--ai generic`, or the adapter in `.playbook.json` | Removing the AI `files.json` lists (drift shows the files `retired`) |
| 3 | Not setting `agentLimits`; once set, an expiring exception | Removing the guard; the config stays the project's |
| 5 | Not setting `prRecord`; once set, an expiring exception | Removing the workflow, after the owner stops requiring it |
| 7 | Not setting `flags`, or having no `docs/flags.md`; once set, an expiring exception | Removing the case from `guard:dated` |
| 9 | Not setting `workflowHardening`; once set, an expiring exception | Removing the cases from the workflow guard |
| 10 | Nothing: verifying is the owner's step | A new ADR |

## 10. Plan

Each step is its own pull request from the newest `main`, after pull request #70 and the release that follows it.

| Step | What | Exit condition | Who |
|---|---|---|---|
| 1 | Rules 9 and 10: workflow hardening, fixed templates, the playbook's own workflows, the verify command; the self-test covers `adapters/ai/`, with a job limit its runner honours | `guard:own-workflows` fails on each bad fixture and passes here | Agent builds; owner merges |
| 2 | Rule 1: the skills' switch-on and switch-off steps; the Claude README and `new-project.md` corrected | `guard:production-switch` passes | Same |
| 3 | Rules 2 and 3: AI adapters ship files, config, `guard:agent-limits` | Every AI adapter scaffolds; `guard:upgrade` passes, also for a project with its own agent config | Same |
| 4 | Rule 5: the record workflow. Then the owner adds it to the required checks | A ready pull request with an empty record can't be merged | Same |
| 5 | Rules 4, 6, 7 and 8: the standard, toggles, the small rules | Their criteria pass | Same |
| Check by hand | On each surface the owner uses: a fresh session can't reach production (again after every release); the agent is refused a merge, a control-file approval and a Release run; the table of what applies where is right; whether a second session gets production while it's switched on is recorded. A `.skill` file verifies, and one attested from a branch is refused. Immutable releases are on | Its checklist in [verify-by-hand.md](../../adr/verify-by-hand.md) passes, after ADR-0001's checklist A | Owner |

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|

## 12. Reviews

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | Turn the shell sandbox on by default in the shipped Claude config? | (a) On, with no retry outside it, and no session if it can't start (b) On, but carry on without it if it can't start (c) Ship only the ask and deny rules | (a): it is the only part of layer 2 that limits what a script does, and one that fails quietly protects nobody. It costs prompts for new hosts, and a machine without the sandbox (native Windows, or Linux missing two packages) needs it installed or turned off locally | |
| D2 | Should a pull request with no recorded review be blocked? | (a) Block, once a project opts in and you make the check required (b) Show it in the summary only (c) Skip it | (a): you merge on that record, so a missing one should be loud. It costs about a minute per push or body edit, and one ruleset step | |
| D3 | Build automatic mutation testing now? | (a) Not now; revisit when an Advanced project has pure logic that moves money or states figures (b) Add an outside tool (c) Write a small one | (a): the stacks have no dependencies today, and a mutation tool would be the first | |
| D4 | Where the agent can only act as your GitHub account, it may be able to merge or press Release as you. What then? | (a) Give it its own account; until it works, record the gap as a High accepted for 30 days (b) Keep your account and renew that acceptance every 30 days: nothing to set up, but only an instruction protects production (c) Don't use those surfaces on a repository that can release: closed now, but no project threads there | (a): your production rule needs it, and GitHub doesn't let you approve a pull request opened as you. A second account hasn't been tried in project threads; if it doesn't work there, choose (b) or (c) | |
| D5 | Does "production access" include reading it? | (a) Yes: no production connection until you switch it on (b) No: a read-only one stays on. Diagnosis is quicker, but any session, also a steered one, can read users' data | (a): the plain reading of your rule. Incidents start from the live-site check and logs, which need no connection | |

## 14. References

- [REQ-002](../../requirements/REQ-002-release-b-agent-era.md), with the findings carried from ADR-0001's review
- This ADR's review and resolutions: [2026-12-30-adr-0002-review](README.md)
- Claude Code: [permissions](https://code.claude.com/docs/en/permissions), [sandboxing](https://code.claude.com/docs/en/sandbox-reference), [sandbox set-up](https://code.claude.com/docs/en/sandbox-setup), [settings](https://code.claude.com/docs/en/settings), [cloud environments](https://code.claude.com/docs/en/cloud-environments), [projects](https://code.claude.com/docs/en/claude-projects); Codex: [rules](https://learn.chatgpt.com/docs/agent-configuration/rules), [connections](https://learn.chatgpt.com/docs/extend/mcp.md), [permissions](https://learn.chatgpt.com/docs/permissions), [config](https://learn.chatgpt.com/docs/config-file/config-basic). All read 2026-12-30
- OWASP Agentic Top 10 (ASI01 to ASI04)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|

## 16. Implementation notes

(None yet.)
