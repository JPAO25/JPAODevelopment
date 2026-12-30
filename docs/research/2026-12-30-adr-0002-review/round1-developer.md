# Developer review: ADR-0002, agent limits in code (branch `claude/adr-0002-agent-limits`, commit `258b2b3`), round 1

## Verdict: go, with conditions
The shape is right: reach first, config second, code host third, and one AI file list per adapter instead of three copies. The two-pass upgrade works because an older drift script never reads the new list. Five gaps block it as written. Two would turn an upgraded project's check red with nothing opted into, against ADR-0001 rule 3. One rule can't be expressed on Codex. The pull-request record job has no workable trigger, required status or answer for bot pull requests. One carried finding has no answer. All five are fixed in the text plus a named test; none needs a different design.

Experiments ran in a scratch directory: `v3.0.0` projects scaffolded, then upgraded with their own drift script against a modified copy of this branch.

## A. Blocking issues

1. **DEV-01: Making the agent config a control file breaks upgraded projects that never opted in (§2 rule 3, §4 row 3).** `guard:control-files` checks every listed path that exists (`adapters/stack/agent-bot/templates/scripts/playbook-guards.mjs:100`). It needs a CODEOWNERS line of its own, not a catch-all. CODEOWNERS is a `seed` file (`adapters/stack/agent-bot/files.json:205-207`), so an upgrade never adds the line. Projects scaffolded from v3.0.0 already have `controlFiles: true`.
   **Reproduced:** a v3.0.0 agent-bot project with its own `.claude/settings.json`, upgraded to a playbook listing `.claude/` as a control file. `--apply` left nothing pending, then `not ok 3 - guard:control-files`, naming `.claude/`. No `agentLimits` key was set. `guard:upgrade`'s fixture has no such file, so the self-test wouldn't see it.
   **Condition:** the agent config paths join the control-file check only when `agentLimits` is on, and the opt-in steps name the CODEOWNERS lines to add. New scaffolds' CODEOWNERS has them from the start. Test: `guard:upgrade`'s fixture gets its own `.claude/settings.json` and `.codex/config.toml`, and passes with no opt-in.

2. **DEV-02: The `id-token: write` check applies on upgrade, with no opt-in (§2 rule 9).** Only "the first and second wait for the `workflowHardening` opt-in". The third fails any job "not named in the project config". That config is a `seed` file (`adapters/stack/agent-bot/files.json:295-297`), so an upgrade can't add the list. A project that already uses `id-token: write` for a cloud login goes red until someone edits the config by hand. ADR-0001 rule 3 makes every new guard inert until opt-in, and REQ-002 AC-1 repeats it.
   **Condition:** all three checks wait for `workflowHardening`, and a missing list in the config means an empty list. Test: an upgrade fixture with an `id-token: write` job passes without the key and fails, naming the job, with it.

3. **DEV-03: The pull-request record check can't block as described (§2 rule 5, D2).**
   - **Where it runs is unsaid, and the obvious place is wrong.** `edited` isn't a default trigger ([GitHub: events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)). Added to `ci.yml`, each body edit reruns the whole Check and cancels the one in progress (`adapters/stack/cloudflare-supabase/templates/github/workflows/ci.yml:17-28`, `cancel-in-progress` on pull requests).
   - **In its own workflow it blocks nothing** until the owner adds it to the required checks in the ruleset. The ADR never mentions that step, yet D2(a) says "Block". If the job is skipped by a condition, it counts as success ([GitHub: required checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)).
   - **Dependabot pull requests always fail.** Every stack ships weekly action updates, which change `.github/workflows/`, so the depth is high. Their bodies have no requirement ID, no "Code review" section and no two reviewers.
   - **"One API call" (§6)** doesn't cover the body and the changed paths, unless the paths come from a checkout.
   - A new workflow in the stack's `files.json` reaches every upgraded project at the first `--apply`, before opt-in, so its runs cost minutes there too.

   **Condition:** the rule names a separate workflow with its own concurrency group. It says the job always starts, reads drafts as Check does, and passes with a notice until `prRecord` is set. Paths come from the checkout, the body from one API call. The opt-in steps and the hand check include making it a required check. Dependency-bot pull requests get a stated path (for example, exempt by the author's login from the event, only when every changed path is a dependency or workflow file). Tests: fixtures for a missing record, a bot pull request, a non-bot author claiming to be one, a draft, a failed API call, and a project without the key.

4. **DEV-04: "Every tool of a connection whose name contains `production`" can't be written for Codex (§2 rule 3, §9 "Naming matters").** Claude's ask rules take tool-name globs that match the full name ([permissions](https://code.claude.com/docs/en/permissions)), so a pattern is possible there. Codex sets approval per named server, in `[mcp_servers.<server-name>]` with `default_tools_approval_mode`; its page documents no name wildcard ([MCP](https://learn.chatgpt.com/docs/extend/mcp.md)). A shipped file can't know the project's server name. The [Codex permissions page](https://learn.chatgpt.com/docs/permissions) also describes unlisted hosts as blocked, not asked about, so "New network hosts ask" is unproven there as well.
   **Condition:** the rule states the floor per adapter, not one floor for both. For Codex, either ship a fixed server name with `prompt` that the README tells the owner to use, or say layer 2 doesn't cover connections there. For Claude, write the exact pattern and prove it by hand with `production`, `Production` and a claude.ai connector, since the page doesn't state case handling. Test: `guard:agent-limits` has a good and a bad fixture for each adapter's own floor.

5. **DEV-05: A carried finding has no answer (REQ-002 AC-2, P-3).** DEV-14 moved "a PR that removes a test says so" to P-3 (`docs/research/2026-12-06-adr-0001-review/round1-resolution.md:45`). Rule 5 doesn't mention removed tests, and no other rule does. SRE-10 (a mutation time limit that reports "did not run") is only implied by D3's deferral. AC-2 asks for every carried finding to be answered.
   **Condition:** rule 5 adds removed test files or test names to what the body must explain, with a fixture, or the ADR rejects it with a reason. Rule 8 says SRE-10's limit applies when a tool is adopted. Add a short table mapping P-1 to P-8 and each carried finding to its rule or deferral.

## B. Should fix

6. **DEV-06: Rule 2 leaves out the engine changes it depends on.** `filesFor` filters on profile only (`adapters/common/templates/scripts/playbook-drift.mjs:37`). I added an entry with an `optIn` field: the current engine wrote the file with no key set. `renderFrom` reads only `<stack>/templates/` (line 56), and an entry that leaves the list is reported `retired` (line 89).
   **Condition:** state that:
   - an entry can carry an opt-in key, honoured by the new engine and allowed only in AI lists, because an older engine ignores it;
   - each entry resolves from its own adapter's folder;
   - lowering the key by exception doesn't report the files as `retired`;
   - an unknown `adapters.ai` value fails by name;
   - with `generic`, `agentLimits` passes with "nothing to check", since a new scaffold sets every key;
   - an existing project changes adapter by editing `.playbook.json`, as `--ai` is only a scaffold option.

   Test each in `guard:upgrade` or the engine's tests.

7. **DEV-07: A project that already has a config gets no help merging it (rule 3).** Reproduced: the file shows `new upstream, path taken`, nothing is pending, and `--merge` fails with "no base copy". The floor guard then fails after opt-in. **Condition:** the guard prints each missing rule ready to paste, and the opt-in steps say so. Test: the fixture's own config plus the pasted rules passes.

8. **DEV-08: The playbook's own checks and package don't cover `adapters/ai/`.**
   - `scripts/check-scope.sh:11` lists `adapters/stack/` and `adapters/common/` but not `adapters/ai/`, so a change to a shipped agent config gets only the quick check, with no scaffold.
   - `skills/new-project/skill.json:69-74` doesn't list the AI adapters. The built `new-project.skill` has 216 `adapters/stack` entries and no `adapters/ai`, so a scaffold run from it can't find the list.
   - The template-exists check (`scripts/selftest.sh:56`) and the duplicate-template check (`scripts/validate.py:205`) read stack folders only.

   **Condition:** extend all four in step 2. Test: scaffold once from the unpacked `new-project.skill`.

9. **DEV-09: Rule 10's verify command fails the self-test where the ADR puts it.** `scripts/selftest.sh:72` rejects this repository's owner handle anywhere in `adapters/`. Adding the command to `adapters/ai/claude/README.md` stopped `selftest.sh --quick` with "a project name or handle is in the skills, core or adapters". `BOOTSTRAP.md:17` already has the command for `jpao`. **Condition:** put the `.skill` command in `BOOTSTRAP.md` and link to it from the adapter by path.

10. **DEV-10: The shell sandbox can be off without anyone knowing (rule 3, D1).** On Linux it needs `bubblewrap` and `socat`. When they're missing, commands run outside the sandbox by default, unless `sandbox.failIfUnavailable` is true ([setup](https://code.claude.com/docs/en/sandbox-setup.md)). A blocked command may also be retried outside it, and what a new host does depends on the permission mode: asked, classified, blocked or allowed ([reference](https://code.claude.com/docs/en/sandbox-reference)). The guard reads only the file, so it passes either way. **Condition:** D1 states the chosen values of `failIfUnavailable` and `allowUnsandboxedCommands` and their cost. "New network hosts ask" is limited to the modes where it's true. The hand check runs the documented probe on each surface.

11. **DEV-11: `guard:own-workflows` isn't defined enough to build (rules 9 and 10).**
    - "The same rules" exists in three versions. Run over this repository's workflows, the agent-bot copy passes (19 of 19). The cloudflare-supabase copy fails 4, because it expects that stack's `release.yml`.
    - "The attesting job builds anything" can't be tested. "Has no checkout, and runs only these steps" can.
    - Quick mode has no Node, so say which mode runs it.

    **Condition:** name only the three new checks plus the pinned, read-only and trigger rules, in one importable place, and list the exact assertions for the build and attesting jobs. Test: one bad fixture for each.

12. **DEV-12: Rule 9 needs its detection rule and its template fixes stated.** The shipped templates fail it today: `ci.yml` in all three stacks checks out without `persist-credentials: false` in the `check` job, and cloudflare-supabase's `release.yml:104` has `${{ github.repository }}` inside `run:`. **Condition:** define "a job that pushes" (for example, a live `git push` in its own steps) and the safe-expression list, in both the Node and Python guards. Fix the templates in the same pull request. Test: every scaffold passes with the key on.

13. **DEV-13: `guard:kill-switch` doesn't enforce rule 4.** Only agent-bot ships it; the other two stacks register it as "nothing autonomous". It tests the bot's own switch (`adapters/stack/agent-bot/templates/tests/guard.test.mjs:28`), not a model feature's. Citing it is the kind of claim ADR-0001 rule 2 removed. **Condition:** rule 4 says `review`, plus `guard:secrets` for keys.

## C. Nice to have

14. **DEV-14: `guard:flags` is larger than its value today (rule 7).** No stack ships `docs/flags.md`, and the ADR names no project with toggles. A new guard needs an ID in three registries, an opt-in key, and Node and Python code. The date logic already exists in `guard:dated`. Reading `docs/flags.md` as one more dated item there gives the same result, still behind a key. If the guard stays separate, `WARN_ONLY_GUARDS` (`scripts/guards.py:65`) must include it, because two stacks have neither Health nor Release.
15. **DEV-15: Step 3 bundles five rules.** The record job is the riskiest piece and deserves its own pull request, apart from the standard and the small text rules.

The empty Requirements table is not a finding: the review process fills it after the last round.

## D. What's good and should stay
- Reach first, and config never called a security boundary. The cloud-session and project-thread limits match [the platform's page](https://code.claude.com/docs/en/settings#settings-in-cloud-sessions).
- Ask rules for deploys and production: they still prompt in the most permissive mode, and they apply without the trust step.
- One `files.json` per AI adapter. An older engine ignores it, so the two-pass upgrade is safe.
- Depth from changed paths, and the body treated as a claim.
- No mutation tool and no hook script now. Saying plainly what attestation proves.
- `check-scope.sh` from the base: a pull request that edits the script then gets the full check.

## E. Claims in the design that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| The workflow guard doesn't look for kept checkout credentials (§1) | True in general, but cloudflare-supabase already requires `persist-credentials: false` in Release's `pick` job | `adapters/stack/cloudflare-supabase/templates/tests/workflows.test.mjs:272` |
| `guard:kill-switch` enforces the model-feature standard (§2 rule 4) | It tests agent-bot's own switch; two stacks have none | DEV-13 |
| The Claude adapter documents the verify command, naming this repository (§2 rule 10) | The self-test rejects the handle there | DEV-09 |
| The record job makes one API call (§6) | Body and changed paths need two sources | DEV-03 |
