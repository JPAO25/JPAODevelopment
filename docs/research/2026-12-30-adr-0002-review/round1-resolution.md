# ADR-0002 review, round 1: resolution

**Resolver:** a separate session on the strongest model, neither author nor reviewer (adr-review step 5), 2026-12-30.
**Input:** draft v1 ([draft-v1.md](draft-v1.md); only its relative links changed) and the three round-1 reports. **Output:** draft v2, in place at [docs/adr/0002-agent-limits-in-code.md](../../adr/0002-agent-limits-in-code.md).

## Summary

61 rows: 46 findings (16 blocking, 22 should fix, 8 nice to have) and 15 rows of section E. E rows have IDs here as `<ROLE>-E<n>`, in the order of each report's table. The SRE report's third nice-to-have has no ID there; here it is `SRE-C3`.

| Outcome | Count |
|---|---|
| Accepted | 60 |
| Rejected | 0 |
| Owner decision | 1 (SEC-01 → D4) |

**Accepted with a different mechanism**, so the reviewer can contest it: SEC-02 (one part), SEC-03, SEC-05 (one part rejected with evidence), DEV-13 and SRE-02.

**Main changes:**
1. **Reach covers the code-host account and one connection for two environments** (SEC-01, SEC-02), and switching production off is a recorded step of three skills (SRE-06).
2. **The config floor checks values, per platform** (SEC-03, DEV-04, SRE-05). Codex has its own, smaller floor.
3. **Nothing changes for a project that hasn't opted in**, except warnings and the record workflow's notice (DEV-01, DEV-02, SRE-04).
4. **The record check has a place, a required-check step, and paths for reverts and dependency bots** (DEV-03, SRE-01, SRE-02).
5. **Smaller:** no separate toggle guard (DEV-14).

**Checked here.** *Run:* the shipped `workflows.test.mjs` against three bad workflows (four-space jobs with write access and a secret; `write-all`; `issue_comment` with write access): all three passed. *Read in the code:* every file and line named below. *Read in the platforms' documentation, 2026-12-30:* the sandbox's defaults and its limits in hosted sessions, `PermissionRequest` hooks, tool-name patterns, `denyInsteadOfPrompting`, the GitHub proxy, project threads and connectors, Supabase's project scoping, Codex's per-server approval. *Not re-run:* the reviewers' upgrade, rollback and packaging reproductions; the code they name reads as they describe.

## Developer

| ID | Severity | Outcome | What changed, or the evidence | For the requirement |
|---|---|---|---|---|
| DEV-01 | Blocking | Accepted (with SEC-09) | §2 rule 3: agent config counts as a control file only once `agentLimits` and `controlFiles` are on; the opt-in step names the CODEOWNERS lines. Confirmed: `playbook-guards.mjs:98-105` checks every listed path that exists, and CODEOWNERS is `seed` (`agent-bot/files.json:205-207`) | The `guard:upgrade` fixture gets its own `.claude/settings.json` and `.codex/config.toml` and passes with no opt-in. New scaffolds' CODEOWNERS has the lines |
| DEV-02 | Blocking | Accepted (with SRE-04, SEC-15) | §2 rule 9: every new case waits for `workflowHardening`, and only warns before it | A missing `id-token` list means an empty one. Upgrade fixture with an `id-token: write` job: passes without the key, fails by job name with it |
| DEV-03 | Blocking | Accepted (with SRE-01, SRE-02, SRE-09) | §2 rule 5 (own workflow, always starts and reports, notice before the opt-in, bots); §6 (one call and a checkout); §9 (cost before the opt-in); §10 step 4 and D2 (the owner makes it required) | Fixtures: missing record, bot, a non-bot claiming to be one, draft, failed call, no key |
| DEV-04 | Blocking | Accepted (with SEC-13) | §2 rule 3: a floor per adapter. Claude: the pattern `mcp__*production*`, valid in ask rules. Codex: approval is set per named server, so its README says layer 2 doesn't cover connections | Good and bad fixture per adapter. By hand: `production`, `Production` and a claude.ai connector (`mcp__claude_ai_…`), because the page doesn't state letter case. Whether Codex can deny `.env` reads (a beta feature) |
| DEV-05 | Blocking | Accepted (with SEC-12) | §2 "Answers to REQ-002" maps P-1 to P-8 and each carried finding; rule 5 (removed tests); rule 8 (a mutation tool's time limit, "did not run") | Fixture: a pull request that deletes a test file, and one that removes a test by name |
| DEV-06 | Should fix | Accepted | §2 rule 2 (an entry can wait for an opt-in key), rule 3 (`generic` passes with "nothing to check"), §9 (an existing project changes adapter in `.playbook.json`) | The key is allowed only in AI lists; each file is read from its own adapter's folder; an excepted key doesn't report files `retired`; an unknown `adapters.ai` fails by name. A test for each |
| DEV-07 | Should fix | Accepted (with SRE-C3) | §2 rule 3: the guard prints what to add | Rules are printed ready to paste; the fixture's own config plus the pasted rules passes; the opt-in steps say so |
| DEV-08 | Should fix | Accepted (with SRE-07, SRE-E6) | §10 step 1: the self-test covers `adapters/ai/`. Confirmed at `check-scope.sh:11`, `skills/new-project/skill.json` (`adapters`) and `selftest.sh:56` | All four places: scope, packaged skill, template-exists and duplicate-template checks. Scaffold once from the unpacked `new-project.skill`; an AI-only change runs the full self-test |
| DEV-09 | Should fix | Accepted | §2 rule 10: the command lives in `BOOTSTRAP.md`, and the adapter links to it. Confirmed: `selftest.sh:72` rejects the handle in `adapters/` | — |
| DEV-10 | Should fix | Accepted (with SRE-05) | D1 states both values and their cost; §9 limits "prompts" to modes that ask; §10's hand check covers the sandbox per surface | The documented sandbox probe, on each surface |
| DEV-11 | Should fix | Accepted | §2 rules 9 and 10: rule 9's cases, and exact statements for the build and attesting jobs; it runs in quick mode | One importable Python place (quick mode has no Node) with the new cases plus the pinned, read-only and trigger rules. The list of allowed steps in the attesting job. One bad fixture each |
| DEV-12 | Should fix | Accepted (with SRE-14) | §10 step 1 fixes the templates first. Confirmed: all three `ci.yml` check jobs, and `release.yml:104` in cloudflare-supabase | "A job that pushes" is a live `git push` in its own steps. The safe-expression list. Both the Node and Python guards. Every scaffold passes with the key on |
| DEV-13 | Should fix | Accepted | §2 rule 4: `guard:secrets` for keys, and `review`. `guard:kill-switch` is no longer named: two stacks register it as "nothing autonomous" and agent-bot's tests its own switch, so the claim was false (ADR-0001 rule 2). The guard itself is unchanged for baseline rule 37 | The standard's kill-switch line points to baseline rule 37 |
| DEV-14 | Nice to have | Accepted | §2 rule 7: no new guard; `guard:dated` reads `docs/flags.md` behind the `flags` key | — |
| DEV-15 | Nice to have | Accepted | §10: the record job is its own step (4) | — |
| DEV-E1 | Wrong claim | Accepted | §1: credentials are checked "in one job only" (`workflows.test.mjs`, `riskGateProblems`) | — |
| DEV-E2 | Wrong claim | Accepted | As DEV-13 | — |
| DEV-E3 | Wrong claim | Accepted | As DEV-09 | — |
| DEV-E4 | Wrong claim | Accepted | As DEV-03; §6 | — |

## Security

| ID | Severity | Outcome | What changed, or the evidence | For the requirement |
|---|---|---|---|---|
| SEC-01 | Blocking | **Owner decision: D4** | §1, §2 rule 1 (the code-host account is part of reach), §4 row 2, §10's hand check, after checklist A. Confirmed: Release's first check is the actor, the branch and the printed word (`release.yml:52-64`), and the platform's page says requests "go out with your real credentials substituted". D4 asks what to do where the agent can only act as the owner. Not known: whether that token may start a workflow; the hand check settles it | From each surface: starting Release, merging without approval and approving a control-file change are refused. The README row says "not protected" where they aren't |
| SEC-02 | Blocking | Accepted, one part by another mechanism | §2 rule 1: limited to staging by the supplier; no write where it can't be separated; one named session, no other thread or task, no outside content; switched off and checked. §10 step 2 corrects the Claude README and `new-project.md`; §8 and §10 repeat the check every release. **Different:** the condition's test, that a second open session can't reach production while it's on, would likely fail, because connectors belong to the account. So other sessions are stopped, and the hand check records what a second one can do | Supplier scoping per stack (a project reference for the database; the hosting account can't be split, so no write connection). Three-part hand check |
| SEC-03 | Blocking | Accepted, by a narrower mechanism | §2 rule 3 and D1: the guard fails on a wrong or missing sandbox value, a hook that answers prompts, a missing rule or an unreadable file, and the config denies edits to the settings files. **Different:** entries that widen access are listed in the Check summary, not matched to a second reviewed list. The config is already a control file the owner approves; a list approved by the same person in the same pull request adds upkeep and no barrier. The local file that outranks it is stated as left over (§4) | One fixture per row of the finding's table: off or missing values and hooks fail; wider lists and `.mcp.json` servers appear in the summary. Setting `agentLimits` without `controlFiles` fails |
| SEC-04 | Blocking | Accepted | §2 rule 9: unreadable files, `write-all`, script inputs, and jobs an outsider can start. Reproduced here: all three workflows pass today. All behind the opt-in (ADR-0001 rule 3) | The three workflows and a script-input case, in the Node, Python and own-workflows guards. Triggers: `issue_comment`, `issues`, `workflow_run`, `discussion` |
| SEC-05 | Blocking | Accepted, one part rejected | §2 rule 10: the command names `main` and hosted runners, and the self-test checks it. **Rejected:** an environment limited to `main` on the attesting job. The attack is a changed `release.yml` run from a branch, and that change can delete the `environment:` line too; the job needs no environment secret (`.github/workflows/release.yml:144-172`), so nothing would stop it. The branch check in the command does. The rest is stated in "What it does not do" | Exact flags as in `BOOTSTRAP.md:17-19`. A missing flag fails the self-test. By hand: a file attested from a branch is refused |
| SEC-06 | Should fix | Accepted | §4: a row for hostile text, with what's left over; §2 rule 1: only the connections the task needs | — |
| SEC-07 | Should fix | Accepted | §2 rule 3 (credential files and token variables hidden), §4 (left over; no production secret where the agent runs) | The list: npm, GitHub CLI, Docker and Kubernetes files, and the usual token variables. The check's own tools still work |
| SEC-08 | Should fix | Accepted (with DEV-03, SRE-01, DEV-05) | §2 rule 5: the reviewed commit, each stack's access and interface paths, "never low risk", the body never echoed, removed tests; D2: the required check | Merging `main` into the branch doesn't make a review old. Fixtures: stale commit, an access path, an unreachable commit |
| SEC-09 | Should fix | Accepted (with DEV-01) | §2 rule 3: AI adapters declare control files, and the guard ships with the stack and runs in the required job | `.claude/`, `.codex/`, `.mcp.json`, `AGENTS.md`. The guard joins `MUST_RUN`, so it can't be quarantined. A missing CODEOWNERS line fails |
| SEC-10 | Should fix | Accepted | §2 rule 10: older files' SHA-256 sums are committed | One list for the releases before attestation. The guide says what immutable releases cover for older ones, once checked |
| SEC-11 | Should fix | Accepted | §2 rule 4: untrusted input, no secrets or other users' data in a prompt, a person's yes, hostile inputs in the evaluation set | — |
| SEC-12 | Should fix | Accepted (with DEV-05) | §2 "Answers to REQ-002" | — |
| SEC-13 | Nice to have | Accepted (with DEV-04) | §2 rule 3: Codex's own floor, and its README says what it can't do | — |
| SEC-14 | Nice to have | Accepted | §2 rule 9: `check-scope.sh` from the base "here and in projects" | — |
| SEC-15 | Nice to have | Accepted (with DEV-02) | §2 rule 9 | — |
| SEC-E1 | Wrong claim | Accepted | §2 rule 1: the code host holds on every surface too, with a separate account; §3 option C | — |
| SEC-E2 | Wrong claim | Accepted | Rule 3 no longer says new hosts ask; §9 says what each mode does | — |
| SEC-E3 | Wrong claim | Accepted | §4 names the local file as left over | — |
| SEC-E4 | Wrong claim | Accepted | As SEC-04 | — |
| SEC-E5 | Wrong claim | Accepted | §4: switching production on does add access for a while | — |

## SRE

| ID | Severity | Outcome | What changed, or the evidence | For the requirement |
|---|---|---|---|---|
| SRE-01 | Blocking | Accepted (with DEV-03) | §2 rule 5, §10 step 4, D2 | Triggers `opened`, `synchronize`, `reopened`, `ready_for_review`, `edited`; own concurrency group; fixed job name; state read at run time. `guard:workflows` fails on `edited` in `ci.yml`, or an `if:`, `paths` or Check's group on the record job. The step goes in `new-project.md` and the changelog |
| SRE-02 | Blocking | Accepted | §2 rule 5: two exceptions, shown loudly. **Chosen:** for a dependency bot, the owner's approval is the review; a revert or incident fix still needs the owner's approval, and "review owed" stays in the status report | The due date for an owed review. Fixtures: a revert of a workflow change and a bot update pass with the note; a person imitating the bot, and a bot change that touches `src/`, fail |
| SRE-03 | Blocking | Accepted | §6 "Rollback" gives the working steps, and `guard:upgrade` runs them. Confirmed: `playbook-guards.mjs:42` (unknown key) and `:69-70` (removed key) | The steps in `playbook-versions.md`, including when the exceptions can go |
| SRE-04 | Blocking | Accepted (with DEV-02) | §2 rule 9 | One upgrade fixture with all of rule 9's cases: warnings first, failures once the key is set |
| SRE-05 | Blocking | Accepted (with DEV-10, SEC-03) | §1 (not enforced in hosted sessions), D1 (both values and their cost), §2 rule 3 (values and unreadable files), rule 1 (the README table separates rules from sandbox) | Fixtures: each value missing, malformed JSON. By hand: a command the sandbox must block, per surface |
| SRE-06 | Blocking | Accepted | §2 rule 1: three skills start and end with the switch, `guard:production-switch` checks they do, the status report says on, off or not checked, and unattended sessions never have it; §6: triage without a production connection. D5 asks whether a read-only connection may stay on | "Not checked" is never shown as off. Where the line is recorded. The skills' context budgets hold |
| SRE-07 | Should fix | Accepted (with DEV-08) | §10 step 1, before step 3 needs it; §2 rule 9: if the base's script can't be used, run everything | Scope fixtures: an AI-only change, no script in the base |
| SRE-08 | Should fix | Accepted | §6 "A blocked session". Confirmed: `denyInsteadOfPrompting` can't be set by a repository | Each README's steps for unattended runs |
| SRE-09 | Should fix | Accepted (with DEV-03) | §6 (one retry), §9 (cost per run) | A superseded record run is cancelled. Compare from a checkout, so a long file list isn't cut short |
| SRE-10 | Should fix | Accepted | §2 rule 7: the way out, the file is a control file, and stacks without Health or Release only warn, by ADR-0001 rule 12 | — |
| SRE-11 | Should fix | Accepted | §10 step 1: a job limit its runner honours; §2 rule 2: each AI adapter scaffolded once. Confirmed: `check.yml:33-34` says 25 minutes on a runner that stops at 15 | — |
| SRE-12 | Should fix | Accepted | §2 rule 8: a fixed number of cases, a time limit, a printed seed | — |
| SRE-13 | Should fix | Accepted | §6 "Turning the config off"; §9: each stack ships the hosts its check needs | The first run of each stack's check passes inside the sandbox |
| SRE-14 | Nice to have | Accepted (with DEV-12) | §10 step 1 | — |
| SRE-15 | Nice to have | Accepted | §2 rule 10: a bad release is fixed by a new patch version | — |
| SRE-C3 | Nice to have | Accepted (with DEV-07) | §2 rule 3 | — |
| SRE-E1 | Wrong claim | Accepted | As SRE-03 | — |
| SRE-E2 | Wrong claim | Accepted | As SRE-04 | — |
| SRE-E3 | Wrong claim | Accepted | §1 | — |
| SRE-E4 | Wrong claim | Accepted | §9 | — |
| SRE-E5 | Wrong claim | Accepted | §2 rule 7 | — |
| SRE-E6 | Wrong claim | Accepted | As DEV-08 | — |

## Found while resolving

- **An agent can't write the shipped settings file.** The config denies it and the sandbox blocks it, so an agent's `--apply` can't update that file. §9 says the owner runs that part. For the requirement: the drift script names the file it couldn't write.
- **D1 to D3 keep their questions.** D1's options now say what happens when the sandbox can't start; D2's says who makes the check required.
- **Removed as unproven:** option D's "fails open by default" (§3). The security reviewer listed it as not checked, and nothing here shows it.
