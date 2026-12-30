# ADR-0002: Agents are limited by what they can reach, then by config, and review effort follows risk

**Status:** Proposed
**Date:** 2026-12-30
**Deciders:** the owner. Written with Claude.
**Builds on:** [ADR-0001](../../adr/0001-sdlc-practices-from-five-role-review.md) (rules 3, 11, 12, 14 and 15), [ADR-0006](../../adr/0006-rust-engine.md), [ADR-0007](../../adr/0007-owner-onboarding.md), [ADR-0008](../../adr/0008-governed-skills.md)
**Serves:** the [Definition of Success](../../definition-of-success.md), items 1, 6 and 9; [REQ-002](../../requirements/REQ-002-release-b-agent-era.md)
**Amended by:** (none yet; dated rows in §15)

## 1. Context

The owner's rule, 2026-12-30: production access is reserved to the owner, as something the owner approves. ADR-0001 put the code-host half of agent limits in place (rule 11) and left the rest, eight practices, to this ADR.

**What's true now** (`main` at `51a743e`):

- **No AI adapter ships a file to a project.** `adapters/ai/*` holds only guides. `scaffold.mjs` and `playbook-drift.mjs` read one list, the stack's `files.json`. The AI adapter is recorded in `.playbook.json` and never used.
- **Production access is a written instruction.** Pull request #70, open today, tells the owner to connect production separately and switch it on only for a release. Nothing in a project checks or limits it.
- **An agent platform's project config doesn't apply everywhere.** Claude's documentation says a repository's `.claude/settings.json` permission rules and hooks work in a terminal, the desktop app and a cloud session started with one repository. They are **not applied in cloud threads of a Claude Project**, nor in a cloud session with several repositories ([settings in cloud sessions](https://code.claude.com/docs/en/settings#settings-in-cloud-sessions), [projects](https://code.claude.com/docs/en/claude-projects#what-threads-pick-up-from-your-repositories), read 2026-12-30). This playbook is itself developed in such threads.
- **Command rules aren't a wall.** The same documentation says a rule such as `Bash(git push *)` misses `git -C . push`, and that neither command rules nor shell sandboxing is a security boundary. Codex calls its rules experimental and loads a project's config only once the user trusts it ([rules](https://learn.chatgpt.com/docs/agent-configuration/rules), [config](https://learn.chatgpt.com/docs/config-file/config-basic)).
- **Parts of Release B are already built.** Skill files and `jpao` are built in a read-only job and attested in a separate one (`.github/workflows/release.yml`). The **code-review** skill has the review-depth table (ADR-0008).
- **Still missing:**
  - the workflow guard doesn't look for untrusted expressions inside `run:`, kept checkout credentials or `id-token: write`;
  - nothing checks the playbook's own workflows, and Check runs the pull request's own copy of `check-scope.sh`;
  - no standard covers a feature that calls a model;
  - nothing notices a pull request with no review recorded, or a release toggle left behind.

**What has to stay true:** ADR-0001's rule 3 (upgrades stay hands-free; new guards wait for an opt-in), rule 15 (no context budget is raised), a tool-free core, and the 2026-12-18 decision that owner signing is dropped.

## 2. Decision

**How the parts interact:**

```mermaid
flowchart LR
  agent["Agent session"] --> reach{"1. Can it reach it?<br/>connection, credential"}
  reach -- no --> stop["Nothing to misuse"]
  reach -- yes --> cfg{"2. Agent config<br/>ask, deny, sandbox"}
  cfg -- "production" --> owner["Owner answers"]
  cfg -- "branch work" --> pr["Pull request"]
  pr --> host{"3. Code host<br/>check, owner's review"}
  host --> main["main"]
  cfg -.->|"not applied in<br/>project threads"| pr
```

1. **Limits come in three layers, and the docs say which one holds where.**
   - **Reach:** an agent's session holds no connection or credential that can change production. The owner switches one on for a release and off after it. This is the only layer that works on every surface.
   - **Config:** the agent platform's own rules, shipped by its adapter (rules 2 and 3). They catch mistakes and ask the owner. They are never described as a security boundary.
   - **Code host:** the ruleset, code-owner review and required check (ADR-0001 rule 11). "No merge" comes from here.

   Each AI adapter's README has a table: surface, whether the config applies there, and what holds if it doesn't. *Enforced by* `review`: a dated hand check, on each surface the owner uses, that a fresh session can't list or change production.
2. **AI adapters ship files.** `adapters/ai/<id>/files.json` has the same shape as a stack's. The shared scaffold and drift engine add the list for the project's `adapters.ai`. The scaffold takes `--ai claude|codex|generic`; without it, the stack's default. A path in both lists fails `validate.py`. A project on an older drift script gets the new script on its first `--apply` and the AI files on a second, after opting in. *Enforced by* `guard:scaffold` (every AI adapter scaffolded once) and `guard:upgrade`.
3. **Each AI adapter with a config format ships one, waiting for the `agentLimits` opt-in.**
   - The files are `sync`, are control files, and are offered to an existing project only once the key is set. A config the project already has is never overwritten.
   - **Denied:** reading `.env` files and private keys.
   - **Asks the owner:** the stacks' deploy and database-push commands, starting a release workflow, and every tool of a connection whose name contains `production`.
   - **Shell sandbox:** as D1 decides. New network hosts ask.
   - `claude` ships `.claude/settings.json`. `codex` ships `.codex/config.toml` and a rules file. `generic` ships nothing: its README says layers 1 and 3 are all it has.
   - The guard compares the project's config with a fixed floor of rules, and fails if one is missing or an allow rule names a production connection.

   *Enforced by* `guard:agent-limits` (new, project) and `guard:control-files`.
4. **Features that call a model follow a standard**, the new `core/engineering/ai-features.md`: the model and prompt are versioned in the repository; an evaluation set runs before either changes; output is untrusted input; tools get the least access; each call and each day has a cap; a kill switch works without a deploy. *Enforced by* `guard:kill-switch` and `guard:secrets` where the stack ships them, otherwise `review`.
5. **A pull request's record is checked against what it changed**, from the `prRecord` opt-in, as D2 decides.
   - The depth comes from the changed paths, never from what the body claims: control files, migrations, workflows and dependency files mean high.
   - The check wants a requirement, ADR or risk ID, and a filled "Code review" section. High depth wants two reviewers named.
   - Over 400 changed lines (lock files and generated files left out), it warns unless the body says why.
   - The body is read from the API as data, in a job with no secrets that also runs when the body is edited. The body is the author's statement, not proof.

   *Enforced by* `guard:pr-record` (new, project) and `guard:workflows`.
6. **Work stays small and moving.** A refactor gets its own pull request. The **status-report** skill lists branches with no commit for two working days. *Enforced by* `review`.
7. **Release toggles expire.** `docs/flags.md`, when a project has it, gives each toggle an owner and an expiry. It's a dated guard: it warns from 14 days before, then fails in Health and at Release (ADR-0001 rule 12). A permanent kill switch isn't a toggle. *Enforced by* `guard:flags` (new, project), waiting for the `flags` opt-in.
8. **Tests of pure logic are tested by hand for now**, as D3 decides. **test-generation** already records one mutation per guard test. A parser of untrusted input also gets property tests: random and hostile input that must never crash it or get through. *Enforced by* `review`.
9. **Workflows can't be turned against the project.** The workflow guard also fails on:
   - an expression inside `run:` that isn't on a short safe list (values reach a script through `env`);
   - a checkout without `persist-credentials: false` in a job that doesn't push;
   - `id-token: write` in any job not named in the project config.

   The first and second wait for the `workflowHardening` opt-in in upgraded projects. The self-test runs the same rules on the playbook's own `.github/workflows/`. Check takes `check-scope.sh` from the pull request's base. *Enforced by* `guard:workflows` and `guard:own-workflows` (new, playbook).
10. **"Signed Skill files" means GitHub's build attestation, and nothing more.** No owner key returns. The Claude adapter documents the one command that verifies a `.skill` file, naming this repository and its Release workflow, to run before adding it. The self-test fails if the Release build job gains a write permission or the attesting job builds anything. The owner turns on immutable releases. Files from before attestation stay installable, so a rollback to them isn't blocked. *Enforced by* `guard:own-workflows` and `review`: the verify step and the setting are checked by hand.

### What it does not do

- It doesn't limit Claude Project threads through repository config, because the platform doesn't read it there. Layer 1 does that work.
- It doesn't configure repositories protected by `jpao init` alone. They have no stack or AI adapter files.
- It doesn't stop an agent that has a production credential and means to use it.

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Do nothing; keep written instructions** | Rejected: "a prompt is a suggestion; code is a rule", and the owner's production rule would rest on every session reading it |
| **B: Repository config only** (REQ-002's draft answer to Q-1) | Rejected as the main control: it isn't applied in project threads and can be sidestepped. Kept as layer 2 |
| **C: Three layers, reach first (chosen)** | Works on every surface, and says plainly where each layer stops |
| **D: A hook script that judges every command** | Rejected for now: more code to maintain, fails open by default, and isn't run in project threads either |
| **E: Managed settings on the owner's machine** | Rejected: the owner dropped the managed model on 2026-12-18, and a device file doesn't reach cloud sessions |
| **F: List agent files in each stack's `files.json`** | Rejected: three copies per AI adapter, and a Codex project would get Claude's config |

## 4. Security (against the baseline)

Baseline rules 15, 27, 35, 36 and 37 apply. No new host, secret or public access.

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| Production database and hosting | A connection or token in the agent's session | Agent session → cloud account | The agent changes production without a yes, by mistake or steered by hostile text (ASI01, ASI02) | Rule 1: not connected (hand check); rule 3: asks (`guard:agent-limits`) |
| Secrets on disk | File reads, shell commands | Project files → agent, then network | A key ends up in a chat, a log or a request | Rule 3: denied reads and the sandbox (`guard:agent-limits`); `guard:secrets` |
| The agent's own limits | A pull request that edits the config | Agent session → `main` | The agent loosens its rules (ASI03) | Control file with code-owner review (`guard:control-files`); the floor (`guard:agent-limits`) |
| The review record | The pull request body | Author → owner's decision to merge | A false or missing review | Rule 5: depth from paths (`guard:pr-record`); the body is treated as a claim |
| Workflow tokens | Branch names, titles and inputs in `run:` | Pull request → runner | Script injection; a token left on disk | Rule 9 (`guard:workflows`, `guard:own-workflows`) |
| `.skill` files | A release asset | Release → owner's agent | A swapped or tampered file (ASI04) | Rule 10: attestation, the verify command, immutable releases (hand check) |

## 5. Privacy

Nothing new is collected. Model features (rule 4) say what a request sends out and follow baseline rules 29, 30 and 34.

## 6. Reliability

- **Kill switch for the config:** a person can turn the sandbox off for themselves in the platform's local settings, without a pull request.
- **A blocked session:** an unattended session that hits an "ask" rule waits or is refused. That is the intended failure.
- **Limits:** the record job has a two-minute limit and one API call. A failed call fails the job.
- **Rollback:** revert the "Playbook vX.Y.Z" pull request. The config files go with it.

## 7. Accessibility

No change.

## 8. Measures

- No fresh session on any surface the owner uses can change production (hand check, repeated each major release).
- `guard:agent-limits` passes on every scaffold with an AI adapter that has a config.
- Every merged high-depth pull request names two reviewers.

## 9. Consequences

- **More prompts at first.** The sandbox asks about each new host until it's allowed.
- **Naming matters.** The production rules match a connection by the word `production` in its name. A connection named otherwise isn't caught by layer 2.
- **The record job costs one short Actions run** per ready pull request and per edit of its body.
- **Three platform formats will change under us.** Each adapter's README dates what was read, and the **skill-review** cycle covers the drift.

**Exit cost of each rule:**

| Rule | A project opts out by | The playbook retires it by |
|---|---|---|
| 1, 4, 6, 8 | Nothing to opt out of (review) | Editing the standard or README |
| 2 | `--ai generic` | Removing the AI `files.json` lists (drift shows the files `retired`) |
| 3 | Not setting `agentLimits`; once set, an expiring exception | Removing the guard; the config stays the project's |
| 5 | Not setting `prRecord`; once set, an expiring exception | Removing the job |
| 7 | Not setting `flags`, or having no `docs/flags.md` | Removing the guard |
| 9 | Not setting `workflowHardening`; once set, an expiring exception | Removing the cases from the workflow guard |
| 10 | Nothing: verifying is the owner's step | A new ADR |

## 10. Plan

Each step is its own pull request from the newest `main`, after pull request #70 and the release that follows it.

| Step | What | Exit condition | Who |
|---|---|---|---|
| 1 | Rules 9 and 10: workflow hardening, the playbook's own workflows, the verify command | `guard:own-workflows` fails on a bad fixture and passes here | Agent builds; owner merges |
| 2 | Rules 1, 2 and 3: AI adapters ship files, config, `guard:agent-limits` | Every AI adapter scaffolds; `guard:upgrade` passes | Same |
| 3 | Rules 4 to 8: the standard, the record job, toggles, the small rules | Their criteria pass | Same |
| Check by hand | Production can't be reached from a fresh session on each surface; the prompts appear where the table says; a `.skill` file verifies; immutable releases are on | Its checklist in [verify-by-hand.md](../../adr/verify-by-hand.md) passes | Owner |

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|

## 12. Reviews

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | Turn the shell sandbox on by default in the shipped config? | (a) On for new projects and on opt-in, with a local off switch (b) Ship only the ask and deny rules | (a): it is the only part of layer 2 that limits what a script does, not just how a command is spelled. It costs prompts for new hosts | |
| D2 | Should a pull request with no recorded review be blocked? | (a) Block, once a project opts in (b) Show it in the summary only (c) Skip it | (a): the owner merges on that record, so a missing one should be loud. It costs one short run per ready pull request | |
| D3 | Build automatic mutation testing now? | (a) Not now; revisit when an Advanced project has pure logic that moves money or states figures (b) Add an outside tool (c) Write a small one | (a): the stacks have no dependencies today, and a mutation tool would be the first | |

## 14. References

- [REQ-002](../../requirements/REQ-002-release-b-agent-era.md), with the findings carried from ADR-0001's review
- Claude Code: [permissions](https://code.claude.com/docs/en/permissions), [sandboxing](https://code.claude.com/docs/en/sandbox-reference), [settings](https://code.claude.com/docs/en/settings), [projects](https://code.claude.com/docs/en/claude-projects); Codex: [rules](https://learn.chatgpt.com/docs/agent-configuration/rules), [permissions](https://learn.chatgpt.com/docs/permissions), [config](https://learn.chatgpt.com/docs/config-file/config-basic). All read 2026-12-30
- OWASP Agentic Top 10 (ASI01 to ASI04)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|

## 16. Implementation notes

(None yet.)
