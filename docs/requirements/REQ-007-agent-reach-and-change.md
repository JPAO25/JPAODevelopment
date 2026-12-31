# REQ-007: The owner decides what an agent can reach and change

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the [Definition of Success](../definition-of-success.md), items 1, 6 and 9. **Priority:** Must. **Release:** unplanned
**From:** [ADR-0002](../adr/0002-agent-limits-in-code.md), rules 1, 2, 3, 9 and 10, and its [review](../research/2026-12-30-adr-0002-review/README.md)
**Depends on:** The release that carries #70 (all but the first slice); ADR-0001's checklist A before the hand checks. REQ-008 depends on this one

## Why

Production access is the owner's to approve, but today only written instructions protect it. This makes the limits real: in what an agent can reach, in its config, and on the code host.

**For whom:** the owner, who approves production; each project that uses the playbook; anyone who installs a skill file.

**How to read the criteria.** They follow the owner's answers of 2026-12-30: D1 (a), D4 (1) (b), D4 (2) (a), D5 (b). "By hand" means a dated step in [verify-by-hand.md](../adr/verify-by-hand.md). A fixture is a small good or bad example that a test must pass or fail.

## Acceptance criteria

### Reach and the production switch (rule 1)

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | With production switched off, no agent session can change it, except through Release where the agent uses the owner's account (AC-4). A read-only production connection may stay on, if the supplier enforces read-only; where it can't, there is none. Other connections are limited to staging by the supplier. | By hand, on each surface the owner uses: a fresh session tries a harmless write to production and is refused; the read-only connection refuses it too | — |
| AC-2 | Each stack's setup steps say how the supplier limits a connection to staging, and how it makes one read-only, or that it can't. The go-ahead standard, the setup steps and the Claude adapter's README say a read-only production connection may stay on, that any session can then read users' data, and that rows are untrusted. They say to connect only what the task needs. For project threads, they say the owner sets connections by hand, for the whole account. | Review: one staging line and one read-only line per supplier in each stack; no write connection where hosting can't be split | Built: the go-ahead standard, the Claude README, and in each stack's setup steps one line for staging and one for read-only per supplier (cloudflare-supabase: Supabase and Cloudflare; the other two have no fixed supplier, so the supplier assessment or the host's ADR answers both) |
| AC-3 | With its own account, the agent is refused a merge, a control-file approval, a Release run and a Release re-run. Where a refusal fails, that surface's README row says "not protected". | By hand, in the playbook's repository, on each surface, after ADR-0001's checklist A | — |
| AC-4 | **A project where the agent uses the owner's account** (D4 (1) is (b)): its risk register has the gap as a High, accepted by the owner for at most 30 days. The setup steps say that only an instruction then stops a merge or a Release, and that the ruleset can't ask for the owner's approval. The status report shows the expiry, and says so when it has passed. | Review of the register row and the setup steps. `guard:dated`: an acceptance past its date. **skill-review** of **status-report**, with cases: inside 30 days, past it, no row | Built: the setup steps with the row to paste; `guard:dated` warns from 14 days before, then fails Health and Release (`tests/risk-register.test.mjs`, `test_risk_register.py`, Health in `dated.test.mjs`); **status-report** with its cases ([review](../research/2026-12-30-production-switch-review.md)). The register row is the owner's, in each project |
| AC-5 | **This playbook's repository** (D4 (2) is (a)): the agent gets its own account there. Until that account passes AC-3, the gap is recorded as a High risk with a 30-day expiry. The owner reads each release's changes before a project upgrades. | By hand: AC-3 with the new account. Review of the entry under "Known limits" in the [delivery record](../adr/delivery-record.md) | — |
| AC-6 | The **release**, **apply-migration** and **production-incident** skills start by switching production on and end by switching it off. Each names one session and one piece of work, and asks for the owner's go-ahead before each action. Each says that unattended sessions never have the switch, and that other threads and scheduled agent tasks stop first. | `guard:production-switch`. Bad fixtures, for each skill: no switch-on step, no switch-off step, no go-ahead step. `guard:budgets`: the skills stay inside their context budgets. **skill-review** of the rest | Built: `guard:production-switch`, with a bad example per step and skill (`scripts/test_guards.py`); `guard:budgets`; [skill review](../research/2026-12-30-production-switch-review.md) |
| AC-7 | While production is on, the session reads only what the task needs from the project's own systems, as untrusted data. An incident can be diagnosed first from the live-site check, workflow logs and Health. | **skill-review** of the three skills | Built: [skill review](../research/2026-12-30-production-switch-review.md) of the three skills |
| AC-8 | Once production is switched off, no session can change it, except as AC-4 accepts. Off means disconnected at the account or revoked, by steps written for each supplier. The result and date are in the record of that release, migration or incident. | By hand, after each production release: try from the switched session, a thread opened before the switch-on, any thread messaged meanwhile, and a fresh one. Record whether a second session had access while it was on | — |
| AC-9 | The status report shows production as on, off or not checked, with the date. "Not checked" is never shown as off. It also lists every hand check past its date. | **skill-review** of **status-report**, with cases: on, off, no record, an overdue check | Built: [skill review](../research/2026-12-30-production-switch-review.md) of **status-report**, with cases for on, off, not checked and an overdue check |
| AC-10 | Each AI adapter's README has a table: surface, whether the rules apply, whether the sandbox does, and what holds if not. It says the config isn't a security boundary. It gives the owner's steps to make an unattended run refuse, and end with a visible "blocked on" message. | Review; by hand: each row in use is tried and dated, with one unattended run | Tables, steps and sources in the three `adapters/ai/*/README.md`; **skill-review** of new-project. By hand: F10 to F16, not run yet |
| AC-11 | Each hand check has a date. It is repeated every 90 days. It is also repeated after a change to the agent's account, a connector, a ruleset, the Release workflow or a surface in use. The branch-built skill file (AC-25) is repeated only after a change to the record or Release workflow. | Review of the checklist's dates and triggers | — |

### Files and config for each AI platform (rules 2 and 3)

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-12 | A new project gets the files of the AI adapter chosen with `--ai`, or its stack's default. The config parses and holds that stack's deploy commands and check hosts. | `guard:scaffold`: every AI adapter once; the Claude adapter on every stack, on a new scaffold and a second `--apply`. Fails: an unknown `adapters.ai`, by name; a path in both lists (`validate.py`). Each file is read from its own adapter's folder | `scripts/test_agent_config.py` (every adapter on every stack, a second `--apply`, an unknown name); `test_guards` (a path in both lists) |
| AC-13 | An upgrade changes no agent behaviour until the project opts in, and never overwrites a config the project already has. | `guard:upgrade` fixtures: old drift script (no opt-in file); new script without the key (none); new script with the key (all arrive); a project with its own `.claude/settings.json` and `.codex/config.toml` and no opt-in (kept, and passes); a key under an exception (files not reported `retired`); `adapters.ai` changed in `.playbook.json` (the new adapter's files) | `guard:upgrade` in `scripts/selftest.sh` (from v3.0.0, without the key and with it); `scripts/test_agent_config.py` (own config kept, key under an exception, changed adapter) |
| AC-14 | When an agent can't write its own settings file during an upgrade, the output names that file. The owner writes it. Where the agent has its own account, that account pushes it. | `guard:upgrade`: a fixture with a settings file that can't be written | `scripts/test_agent_config.py` (a settings file that can't be written is named, the rest arrives) |
| AC-15 | A change to only an AI adapter gets the playbook's full self-test. The packaged **new-project** skill can scaffold with each AI adapter. | Self-test: an AI-only change returns `full`; a missing template and a duplicate template under `adapters/ai/` each fail, also in the opt-in list; one scaffold runs from the unpacked skill | Self-test half built: `test_own_workflows` (an AI-only change returns `full`), `test_guards` (missing, duplicate and unlisted templates); `scripts/test_agent_config.py` (a scaffold from the unpacked skill) |
| AC-16 | With `agentLimits` on, the Claude config refuses to read `.env` files and private keys, or to edit the settings files. It asks before the stack's deploy and database-push commands, starting a release workflow, and production tools. Codex asks before the same commands, and its sandbox has no network. Its README says what it can't match. | `guard:agent-limits`: one good and one bad fixture per adapter, for each floor rule. By hand: connections named `production` and `Production`, and an account connector; whether Codex can refuse `.env` reads | `guard:agent-limits`, on the shared cases in `tests/agent-limits-cases.json`; the shipped rules written out in `scripts/test_agent_config.py`; what Codex can't match is in its README. By hand: F12 to F14, not run yet |
| AC-17 | On a surface that enforces it, a shell command can't reach a host off the list. It can't retry outside the sandbox, and no session starts without the sandbox. Commands can't see the npm, GitHub CLI, Docker or Kubernetes credential files, or the usual token variables. | By hand: the platform's documented sandbox probe, on each surface; each stack's check passes inside the sandbox on its first run. `guard:agent-limits`: the hidden files and variables are in the config | The sandbox values, hidden files and variables: `guard:agent-limits`, and written out in `scripts/test_agent_config.py`. By hand: F10, F11 and F15, not run yet |
| AC-18 | With `agentLimits` on, the required check fails when the config loses a limit, and prints what to add. Pasting that makes it pass. It can't be quarantined. | `guard:agent-limits`, listed in `MUST_RUN`. **Fails:** malformed file; missing floor rule; each sandbox value of D1 off, and each missing; a hook that answers permission prompts; an allow rule for a production connection; a missing shipped Codex line. **Passes:** the shipped file; a project's own config plus the pasted rules; `generic` with every key on ("nothing to check"); an extra Codex line ("the rest wasn't read") | `guard:agent-limits`, in `MUST_RUN`, on the shared cases |
| AC-19 | The owner sees every way a project's config differs from the shipped one, and every `.mcp.json` server, in the Check summary. | `guard:agent-limits`; each of these is listed: a plugin entry, a wider excluded command, host, write path or allow rule, a server, an extra Codex line | `guard:agent-limits`, on the shared cases' expected summary lines |
| AC-20 | An agent can't change its limits without the owner's review. The opt-in step names the CODEOWNERS lines to add, and new scaffolds have them. Where the agent uses the owner's account, only an instruction holds this. | `guard:control-files`. **Fails:** `agentLimits` without `controlFiles`; a missing CODEOWNERS line for `.claude/`, `.codex/`, `.mcp.json` or `AGENTS.md`. **Passes:** every new scaffold | `guard:control-files` on every scaffold; `scripts/test_agent_config.py` (each line missing, on each stack) |

### Workflows and Release (rules 1 and 9)

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-21 | Only the owner can start or re-run a project's Release. The changelog tells the owner to delete earlier Release runs after upgrading, because a re-run uses its old workflow. Where the agent uses the owner's account, the check can't tell them apart (AC-4). | `guard:workflows`, one bad fixture per job that checks the owner: the re-run check is missing. It warns without `workflowHardening` and fails with it. By hand: AC-3 in the playbook's repository; in a project, earlier runs are gone | Guard built: `tests/workflow-cases.json` and `guard:upgrade`. The checks by hand are left |
| AC-22 | With `workflowHardening` on, the required check fails on a workflow that could be turned against the project. Without it, the same cases only warn. | `guard:workflows`, in both the Node and Python versions, with the fixtures below; one `guard:upgrade` fixture holds every case: it warns, then fails once the key is set | Built: `tests/workflow-cases.json`, run by both versions; `guard:upgrade` puts each bad case in a project on each stack: it warns, then fails with the key. Four cases aren't in it, because an older rule fails them without the key (`olderRule` in the file) |
| AC-23 | Every new scaffold passes with the key on. The playbook's own workflows meet the same rules. | `guard:scaffold` with the key on; `guard:own-workflows`, in quick mode too, with one bad fixture per case below, and for the pinned-action, read-only and trigger rules | Built: `guard:scaffold` with the key on, all stacks and profiles; `guard:own-workflows` in quick mode; `scripts/test_own_workflows.py` |

**Fixtures for AC-22 and AC-23:**

- **Can't be read:** jobs indented four spaces, with write access and a secret; no jobs found; flow style.
- **Too much access:** `write-all`, at the top and in a job; `id-token: write` in a job the project config doesn't name (the failure names the job; no list means an empty one). Also a pull-request workflow with `id-token: write` and `actions: write` at the top, which its jobs inherit.
- **Untrusted text:** an expression off the safe list, in `run:` and in an action's script input. The same value passed through `env` passes.
- **Checkout:** no `persist-credentials: false` in a job that doesn't push. A job pushes only if its own steps have a live `git push`.
- **Outsider triggers:** write access or a secret in a job started by `issue_comment`, `issues`, `workflow_run` or `discussion`.

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-24 | A pull request can't shrink its own check by editing the scope script, here or in a project. Check and Release have time limits that their runners honour. | Scope fixtures: a changed script (the base's copy decides); no script in the base, and one that fails (everything runs). The full self-test is timed on the smaller runner | Built: `scripts/test_own_workflows.py` runs the scope step of Check and of each stack, also for code moved into the docs. Limits are 15 minutes, the runner's own; the full self-test took 3 to 7 minutes on that runner in 6 runs on 2026-12-30 |

### Skill files (rule 10)

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-25 | Anyone can check a `.skill` file before adding it, with one command in `BOOTSTRAP.md`, which the Claude adapter links to. A file built from `main` verifies. A file built from a branch is refused. | Self-test, one bad fixture per missing part: `--repo`, `--signer-workflow`, `--source-ref refs/heads/main`, `--deny-self-hosted-runners`. By hand: one good file and one built from a branch | Guard built: `test_own_workflows` (each part of the command dropped or changed, and an added one). By hand: [F2 and F3](../adr/verify-by-hand.md#f-adr-0002-agent-limits), after v4.0.0 |
| AC-26 | The jobs that build release files can't write to the repository, and the job that attests them runs only its fixed list of steps. | `guard:own-workflows`. Bad fixtures: a build job with write access; an attesting job that checks out code; a step off the list | Built: `guard:own-workflows`; `test_own_workflows` has the three bad fixtures and four more |
| AC-27 | Published releases can't be changed, and a bad one is fixed by a new patch version. Files from before attestation can still be installed, and checked against one committed list of SHA-256 sums. The guide says what the setting covers for older releases. | By hand: the setting is on; one older file matches its sum. Review of the guide | Built: [the list of sums](../skill-file-sums.sha256), all 120 files from v1.0.0 to v3.0.0, downloaded and compared with the code host's own digests; the guide in `BOOTSTRAP.md`. By hand: F1 and F5 |

## When things go wrong

| Situation | What the owner sees | Criterion |
|---|---|---|
| Nobody recorded switching production off | "Not checked", never "off" | AC-9 |
| The supplier can't make a production connection read-only | The setup steps say so, and no everyday production connection exists | AC-1, AC-2 |
| The agent's own account doesn't work in project threads | The owner makes a new choice for the playbook's repository | AC-5 |
| The 30-day acceptance runs out | The status report and the dated guard say so | AC-4 |
| An unattended session meets a question | It refuses and ends with "blocked on", instead of waiting | AC-10 |
| The sandbox can't start | No session | AC-17 |
| The project already has an agent config | It is kept, and the guard prints what to add after the opt-in | AC-13, AC-18 |
| A config or workflow can't be read | A failure that names the file | AC-18, AC-22 |
| The base has no scope script | Everything runs | AC-24 |
| A skill file doesn't verify | The command refuses it, and the guide says not to add it | AC-25 |

## Security acceptance criteria

| ID | Who may and may not | Input accepted and refused | Limits per caller | Data stored, how long, who reads it | Sent outside, to whom | When it fails | Proof | Evidence |
|---|---|---|---|---|---|---|---|---|
| SEC-1 | Only the owner switches on access that can change production, or runs and re-runs Release. No unattended session, and no agent account. Where the agent uses the owner's account, only an instruction holds this | Rows, logs and pages are untrusted, and never a go-ahead | One session and one piece of work per switch; one go-ahead per action | The switch's state and date, in the work's record; no credential | Nothing new | Shown as "not checked" | AC-1, AC-3 to AC-8, AC-21 | — |
| SEC-2 | The owner approves a change to the limits. The agent can't edit them unseen. Where the agent uses the owner's account, only an instruction holds this | A malformed config, an answering hook or a production allow rule is refused | The stack's listed hosts only | The config, in the repository; no secret in it | Nothing new | The required check fails | AC-16 to AC-20 | See AC-16 to AC-20 |
| SEC-3 | A job an outsider can start gets no secret and no write access | Branch names, titles and inputs never become code | Named jobs only for `id-token: write` | No token left on disk after a checkout | Nothing new | An unreadable workflow fails | AC-22 to AC-24 | — |
| SEC-4 | Only the Release workflow on `main`, on hosted runners, makes files that verify | A branch build or a changed file is refused | None: verifying is a read | Older files' sums, in the repository | The verify command asks the code host | Don't install | AC-25 to AC-27 | — |

Each new guard's pull request also gets the security reviewer's diff-only review.

## Out of scope

- How a pull request's review is recorded, and features that call a model: REQ-008.
- Configuring project threads, or repositories protected by `jpao init` alone. Reach and the code host cover them.
- Stopping an agent that has a production credential and means to use it.
- Stopping hostile text from steering an agent. Reach and the owner's review limit the damage.
- A hook that judges every command, managed settings, and any owner signing key.
- Seeing a local settings file, which outranks the shared one.

## First slice and order

**Thinnest first slice: AC-21.** The stack's Release checks who re-ran it, in both jobs that check the owner. #70 built the check and its test in the template. ADR-0002's pull request added the changelog line about earlier runs. What is left is the guard case for a project that edited its own Release (step 2).

Then, in ADR-0002 §10's order: AC-22 to AC-24, and AC-15's scope and template checks (step 2); AC-25 to AC-27 (step 3); AC-2, AC-4's setup steps, status line and guard case, AC-6, AC-7 and AC-9 (step 4); AC-10, AC-12 to AC-20 (step 5). The owner's hand checks come last, except AC-4's register row and AC-5, which start now. Each step is split into tasks before building.

## Ready to start (Definition of Ready)

- [x] Every criterion has its proof named
- [x] One owner
- [ ] Split into tasks of about 6 files and 2 criteria (the **plan-implementation** skill)
- [ ] Dependencies named, none blocked: waits on the release that carries #70, except the first slice
- [x] An ADR: ADR-0002
- [x] Security acceptance criteria filled in
- [x] Owner decisions D1, D4 and D5 made

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0002](../adr/0002-agent-limits-in-code.md), rules 1, 2, 3, 9 and 10 |
| Pull requests | — |
| Tests | — |
| Depends on | ADR-0001 rule 11 (its checklist A) |
| Replaces | REQ-002's provisional P-1, P-7 and P-8, once ADR-0002 is accepted |

**Criteria by rule:** rule 1: AC-1 to AC-11, and AC-21. Rule 2: AC-12 to AC-15. Rule 3: AC-16 to AC-20, with AC-10, AC-13 and AC-14. Rule 9: AC-21 to AC-24. Rule 10: AC-25 to AC-27.
