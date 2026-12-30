# Developer review: ADR-0002, agent limits in code (draft v2, commit `cc6b46b`), round 2

## Verdict: go, with conditions
Fourteen of the fifteen round 1 findings are closed. DEV-03 stays open on one point, the dependency-bot path. Two gaps block the text as written, and each needs about one sentence. The shipped Claude config has no way to get "the stack's" commands and hosts. The bot exception doesn't cover the file every bot update forces to change. Neither needs a different design. The two-pass upgrade and the rollback both worked when tried.

How I know is marked on each point: **ran**, **read** or **inferred**. Experiments used copies under `/tmp`, never this checkout. I didn't read the other round 2 reports.

## 1. Round 1 findings

"Carried" means the ADR has the rule, and a test or definition sits only in the resolution's "For the requirement" column. Those entries must reach the requirement files, or the finding reopens.

| ID | Now | Evidence |
|---|---|---|
| DEV-01 | Closed | Rule 3: agent config is a control file only when `agentLimits` and `controlFiles` are both on, and the opt-in step names the CODEOWNERS lines. That avoids the failure caused by `playbook-guards.mjs:100` (read). Fixture carried |
| DEV-02 | Closed | Rule 9: every new case waits for `workflowHardening` and warns before it (read). "A missing list means an empty list" is carried |
| DEV-03 | **Still open, bot path only** | Closed: own workflow, always reports, notice before the opt-in, the required-check step, one call and a checkout (rule 5, §6, §10, D2). Open: the bot exception fails on real bot updates. See DEV-R2-02 |
| DEV-04 | Closed | Rule 3 has a floor per adapter. The permissions page says ask and deny rules take a glob matched against the full tool name, so `mcp__*production*` is valid. It doesn't state letter case, so the hand check is still needed (read, 2026-12-30) |
| DEV-05 | Closed | Rule 5 asks for a reason when a test is removed. Rule 8 has the time limit and "did not run". "Answers to REQ-002" maps P-1 to P-8 and the carried findings (read) |
| DEV-06 | Closed | Rule 2 names the opt-in key. A prototype engine worked (ran, section 3). The other engine details are carried |
| DEV-07 | Closed | Rule 3: the guard "prints what to add" (read). The paste-and-pass test is carried |
| DEV-08 | Closed | §10 step 1 covers `adapters/ai/`. The resolution names all four places. `skills/new-project/skill.json` still lacks the AI adapters, as expected before the build (read) |
| DEV-09 | Closed | Rule 10 puts the command in `BOOTSTRAP.md`, outside the folders `selftest.sh:72` searches (read) |
| DEV-10 | Closed | D1(a) states both values and their cost. §9 limits prompts to modes that ask. §1 says hosted sessions don't enforce the sandbox (read) |
| DEV-11 | Closed | Rules 9 and 10 list exact, testable statements, and quick mode is named. This repository's checkouts all set `persist-credentials: false`, and none of its `run:` blocks holds an expression, so the guard can pass here (ran a scan) |
| DEV-12 | Closed | §10 step 1 fixes the templates. My scan found four checkouts to look at besides Release's pushing job, and one expression inside `run:` (`release.yml:104` in cloudflare-supabase). Only the three `check` jobs need the setting; the fourth is a job that pushes (ran). "A job that pushes" and the safe list are carried |
| DEV-13 | Closed | See section 3 |
| DEV-14 | Closed | Rule 7 reuses `guard:dated` behind the `flags` key (read) |
| DEV-15 | Closed | The record job is step 4, alone (read) |

## 2. New findings

### A. Blocking

1. **DEV-R2-01: One Claude config can't hold "the stack's" commands and hosts (rules 2 and 3, §9).** Rule 3 says the file asks before "the stack's deploy and database-push commands". §9 says "each stack ships the hosts its own check needs". But rule 2 gives each AI adapter one list, and option F rejects a copy per stack. Nothing says how stack values reach the file.
   The engine fills placeholders only from values recorded in the project's `.playbook.json` (`playbook-drift.mjs:33-35`, `:56`). An upgraded project has no such value, and an unknown placeholder is left as it is.
   **Ran:** I built rule 2's engine in a copy, with a `{{DEPLOY_COMMANDS}}` placeholder. After the opt-in and the second `--apply`, the project held `{"permissions":{"ask":[{{DEPLOY_COMMANDS}},…`, which is not valid JSON. The guard would then fail on a file the playbook itself wrote.
   **Condition (one sentence in rule 2):** each stack's `adapter.json` lists its deploy commands and check hosts, and the engine renders them from the playbook in hand, not from the project's record. Test: for every stack with the Claude adapter, on a new scaffold and on a second `--apply`, the file parses and holds that stack's commands.

2. **DEV-R2-02: The dependency-bot exception doesn't cover the bill of materials (rule 5; keeps DEV-03 open).** The exception is for a pull request "changing only dependency files and action pins". The committed `sbom.cdx.json` lists every action pin and package, and `guard:sbom` compares it exactly.
   **Ran:** in a fresh v3.0.0 agent-bot project I changed only one action's pin, as the weekly update does. The check failed: "sbom.cdx.json is out of date". After regenerating it, the check passed, with `sbom.cdx.json` as a third changed file. That file is neither a dependency file nor a pin. So a bot update either fails Check or loses the exception, and then needs an ID and two reviewers every week.
   **Condition:** add "and the regenerated bill of materials" to the exception. `guard:sbom` already proves its content. Test: a bot pull request with pins plus the regenerated file passes; the same with one other file fails.

### B. Should fix (not blocking)

3. **DEV-R2-03: "Unless only docs changed" lets control files through (rule 5).** Rule 5 makes control files high depth, then exempts docs-only changes. `docs/security/risk-register.md` is both, and rule 7 adds `docs/flags.md`. **Ran:** a change to the risk register alone gets `docs` from the shipped `check-scope.sh`, while the control-file summary lists it. The same gap sits in "only docs changed since". **Fix:** "docs, other than control files", in both places.
4. **DEV-R2-04: Merging `main` makes a review out of date (rule 5).** The text allows "only docs changed since" the reviewed commit. **Ran:** after merging `main` into a reviewed branch, `git diff <reviewed> HEAD` lists `main`'s code file, although the branch added nothing. The resolution promises this case is safe, but the ADR says the opposite. **Fix:** add "changes merged in from `main` don't count". Hand-made conflict fixes do count.
5. **DEV-R2-05: The revert exception isn't defined enough to build (rule 5).** An incident fix often undoes nothing, so it can't "name what it undoes". The exception also rests on the body, so the author's claim can switch off high depth. Nothing says where "review owed" is stored or what makes it done (read). **Fix:** a revert names the pull request it reverts, and an incident fix names its incident. The owed review is a tracker item, closed by the recorded review. Keep "shown loudly".
6. **DEV-R2-06: The Node guard has nothing to parse Codex's files with (rule 3).** The guard "fails on a file it can't parse". Codex's config is TOML, and its command rules are Starlark files under `.codex/rules/` ([rules](https://learn.chatgpt.com/docs/agent-configuration/rules)). Node has no built-in reader for either, and the stacks have no dependencies. The Python stack can read the TOML only (read; the size of the work is inferred). **Fix:** for Codex, the guard looks for the shipped floor lines exactly and says "can't confirm" otherwise. The stated floor stays the same.
7. **DEV-R2-07: Step 4's exit condition can't be met by its own pull request (§10).** "A ready pull request with an empty record can't be merged" needs a playbook release, a project that upgraded and opted in, and the owner's ruleset change. The record job is a project guard, so this repository doesn't run it (read). **Fix:** the exit condition is that the fixtures pass and every scaffold passes. Move the blocked merge to the hand-check row.

### C. Nice to have

8. **DEV-R2-08: The record job reads its own rules from the pull request (rule 5).** Rule 9 takes `check-scope.sh` from the base, but not this job's script or path lists. They are control files, so the owner does see a change. **Fix:** use the base's copy when it has one (inferred).
9. **DEV-R2-09: Step 1 is three pieces of work.** It holds the workflow guard in Node and Python, rule 10, and the self-test's coverage. It can merge alone, but it is a large review, against rule 6. **Fix:** split off rule 10. Also check Release's `build` job, which runs the full self-test under a 10-minute limit (`release.yml:83`). The full self-test took 3 min 39 s here on four cores (ran); time on the smaller runner wasn't measured.

## 3. The mechanisms that changed

**DEV-13, `guard:kill-switch` dropped from rule 4: right, keep it.** Only agent-bot ships that guard, and it tests the bot's own switch. The guard stays for baseline rule 37 (`security-baseline.md:86`), so nothing is lost. Rule 4 still demands a kill switch and says honestly that `review` checks it.

**Opt-in entries and the two-pass `--apply`: buildable.** Ran, from a v3.0.0 project to a modified copy of this branch:
- Pass 1, with the old script: the new script arrived, no AI file was written, nothing was pending, and 88 tests passed.
- `agentLimits` set, then pass 2: the AI file was written and recorded, and 88 tests passed.
- Only the stack values failed (DEV-R2-01). Rule 5's workflow sits in the stack's list and so arrives before the opt-in; the ADR says so in §9.

The key must stay limited to AI lists, because an old engine ignores it. That is in the resolution only, so it must reach the requirement.

**Rollback (§6): works.** Ran v3.0.0's own guard functions on a record with the two new keys. Kept, they fail as unknown. Removed without an exception, they fail. Removed with a dated exception each, they pass.

**Rule 5's depth from paths: buildable,** once DEV-R2-03 and DEV-R2-04 are fixed. Paths come from git and the lists from the stack. Checking "only action pins" needs a line comparison: the same action, with a new SHA and comment. The two exceptions need DEV-R2-02 and DEV-R2-05.

**Can each step merge alone?**

| Step | Alone? | Note |
|---|---|---|
| 1 | Yes | Large (DEV-R2-09). Its `adapters/ai/` coverage has nothing to test until step 3 |
| 2 | Yes | Text and one playbook guard. The three skills have room in their budgets: 134, 125 and 144 of 200 lines (ran) |
| 3 | Yes, after step 1 | Needs DEV-R2-01 first |
| 4 | Yes | Its exit condition needs changing (DEV-R2-07). The status report's "review owed" belongs here |
| 5 | Yes | Four independent rules; `index.json` has room, 101 of 150 lines (ran) |

## 4. Text that can go

V2 is 4,061 words against 2,660. These cuts lose no rule, test or owner decision. My estimate is 450 to 550 words.

| Where | Cut | Why it's safe |
|---|---|---|
| §1, "Production access is a written instruction" | The sentence about pull request #70 | It goes stale on merge; §10 already names it |
| §1, "Command rules aren't a wall" | The Codex sentence | Rule 3 has Codex's floor, and its README has the details |
| §1, "Parts of Release B are already built" | The whole bullet | The REQ-002 table says both |
| §1, "Still missing" | The whole list | Rules 4, 5, 7 and 9 each imply the gap; evidence is in the round 1 reports |
| §2, rule 1, "Config" | "The docs never call them one" | "They are not a security boundary" is the rule |
| §2, rule 5, last bullet | "It is the author's statement, not proof" | §4's review-record row says it |
| §2, rule 8 | "**test-generation** already records one mutation per guard test" | It describes today, not a rule |
| §2, "What it does not do" | The second bullet | §4's hostile-text row says it |
| §3, options D and F | Everything after the first reason | One reason is enough |
| §4, intro | "What ships adds no host, secret or public access" and the next sentence | Rule 1 already limits it |
| §6, "Turning the config off" and "An incident" | Merge into one line each | D1 and D5 cover the rest |
| §8, second measure | The whole line | It repeats `guard:agent-limits` |
| §9, "Naming matters" and "Three platform formats" | Both bullets | Rule 1 says limits don't rest on names; the README table is dated |
| §9, exit-cost table | Merge rows 3, 5, 7 and 9 into one | They share one answer: don't set the key; once set, an expiring exception. Keep each rule's retirement in a few words |
| §13, D1 and D4 | The last sentence of each recommendation, shortened | Keep every option and its cost |

Keep the diagram, the REQ-002 table, §4's "Left over" notes and "What it does not do" bullets 1 and 3.

## 5. What's good and should stay
- Reach first, and a table of what applies on each surface.
- Every new case waits for an opt-in, so upgrades stay hands-free.
- No new toggle guard, no mutation tool and no hook script now.
- The record check says it reads a claim, and never says "low risk".
- Rollback steps that the upgrade test runs.

## 6. Claims that are wrong

| Claim | What I found | Evidence |
|---|---|---|
| Resolution, DEV-06: rule 3 says `generic` passes with "nothing to check" | Rule 3 says only that `generic` ships nothing. A new scaffold sets every key, so the requirement needs the pass | Read |
| Resolution, SEC-08: merging `main` doesn't make a review old | Rule 5's text says it does | DEV-R2-04, ran |
| §9: each stack ships its hosts | No mechanism in rule 2 | DEV-R2-01, ran |
