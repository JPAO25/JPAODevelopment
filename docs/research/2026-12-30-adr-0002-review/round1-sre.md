# SRE review: ADR-0002, agent limits in code (branch `claude/adr-0002-agent-limits`, commit `258b2b3`)

Round 1, blind. Reviewed from the ADR, the repository and vendor documentation read on 2026-12-30. The self-test and three small reproductions ran in a scratch copy.

## Verdict: go, with conditions

Three layers with reach first is the right design, and the ADR is honest that config is not a boundary. Six gaps block it as written. The record check as described either blocks nothing or interferes with Check (SRE-01), and it has no path for a revert, a hotfix or a bot (SRE-02). The stated rollback fails the playbook's own opt-in guard (SRE-03). One new workflow rule skips the opt-in and can turn an upgrade red (SRE-04). The sandbox fails open by default (SRE-05). The main control, reach, has nothing that notices when production is left connected (SRE-06). Each needs a rule sentence and a test, not a redesign.

## A. Blocking issues

1. **SRE-01: The record check has no defined place, and both obvious ones fail (§2 rule 5, D2, §10).**
   - *As a separate job or workflow*, it blocks nothing until the owner adds its name to the ruleset. The setup steps require only `check` (`adapters/stack/agent-bot/skills/new-project.md:23`, `adapters/stack/cloudflare-supabase/skills/new-project.md:50`). The ADR has no such owner step, so D2 (a), "Block", would only show a red mark.
   - *Inside `ci.yml`*, adding `edited` to the triggers (`ci.yml:11`) means each body edit enters the group `check-<PR>` with `cancel-in-progress` (`ci.yml:17-19`). An edit cancels the running tests and starts them again. If the edited run skips the tests to save time, it reports a green `check` with nothing tested. That is the failure `core/process/ci-standard.md:34` records from a past project.
   - The ADR doesn't say what the job reports on a draft, or that it runs on a new push. A push changes the paths, and so the depth.

   **Condition:** Rule 5 says:
   - the record check is its own workflow, with its own concurrency group and a fixed job name;
   - it runs on `opened`, `synchronize`, `reopened`, `ready_for_review` and `edited`, always reports, and is never skipped by a job-level `if`;
   - it reads the body and draft state from the API at run time, and a draft's green result can't stand once the pull request is ready;
   - the owner adds its name to "Protect main" after the workflow is on `main` and before `prRecord` is described as blocking. This is a step in §10, `new-project.md` and the changelog.

   Tests: `guard:workflows` fixtures fail if `edited` is added to `ci.yml`, if the record job has an `if:` or `paths`, or if it shares Check's group. The hand check shows a ready pull request with an empty record can't be merged.

2. **SRE-02: The record check blocks reverts, hotfixes and dependency updates (§2 rule 5, §6).**
   - Workflows, migrations, control files and dependency files all mean "high", which needs two named reviewers. A revert of a bad workflow or dependency change touches the same paths. So does the ADR's own rollback, reverting the "Playbook vX.Y.Z" pull request, which also passes 400 lines.
   - The production-incident skill tells the agent to make the smallest undo first (`skills/production-incident/SKILL.md`, step 2). The ADR gives no emergency path.
   - Every stack ships weekly Dependabot pull requests for actions and packages (`adapters/stack/agent-bot/templates/github/dependabot.yml`). A bot writes no "Code review" section and names no reviewers, so each one, including a security fix, stays red until someone edits its body.
   - An expiring exception isn't an emergency path: it needs a pull request that changes `.playbook.json`, which is itself a control file.

   **Condition:** Rule 5 defines two cases:
   - *Revert or incident:* the body names the incident or reverted pull request, and the check passes with a loud summary line that the review is owed, with a due date. The owner's code-owner review still applies. The job must not decide this from a label or claim alone without showing it.
   - *Dependency bot:* recognised by the pull request's author from the API, never by its title or body, and only when just dependency files or workflow action pins changed. It needs one recorded review or the owner's approval, as the ADR decides.

   Tests: fixtures for a revert of a workflow change, a bot update, a person imitating the bot in the title, and a bot pull request that also changes `src/`. The first two pass with the note; the last two fail.

3. **SRE-03: The rollback in §6 fails the project's own check (§6 "Rollback").** "Revert the 'Playbook vX.Y.Z' pull request. The config files go with it" isn't true once the project has opted in. Reproduced with the current `playbook-guards.mjs`, which stands for the previous version after a revert:
   - keeping `agentLimits` gives `optIns: unknown key "agentLimits"` (`playbook-guards.mjs:42`);
   - removing it gives `optIns.agentLimits was removed: opt-ins only go up` (`:69`);
   - removing it and adding a live exception passes.

   The config files also arrive in a later `--apply`, after the opt-in (rule 2), so they may not be in the reverted pull request at all.

   **Condition:** §6 and `playbook-versions.md` ("Rolling back a playbook release") give the working steps: revert, remove the four new keys, add a dated exception for each, and remove the AI config if it came in a later pull request. Or the previous release gets a patch that accepts the four keys. Test: the self-test upgrades a fixture, opts in to all four keys, applies again, follows the written rollback, and the older version's check passes.

4. **SRE-04: The `id-token: write` rule isn't behind an opt-in, so an upgrade can turn a project red (§2 rule 9).** "The first and second wait for the `workflowHardening` opt-in" leaves the third active at once. An upgraded project that already uses OIDC fails `guard:workflows`. Its allowlist would be in the project config, a seed file that `--apply` never changes (`files.json`: `tests/playbook.config.mjs` is `seed`). `guard:workflows` is one of the guards the required job always runs (`ci.yml:65`), so the upgrade pull request can't merge without a hand edit. This contradicts §1 ("new guards wait for an opt-in") and REQ-002 AC-1.

   **Condition:** All three cases wait for `workflowHardening`, and warn before it. Test: `guard:upgrade`'s fixture gets a project workflow with `id-token: write`, a checkout without `persist-credentials: false`, and an expression in `run:`. It upgrades with warnings only, then fails on all three once the key is set.

5. **SRE-05: The sandbox fails open, and doesn't run where the ADR implies (§1, §2 rule 3, §6, D1).** Claude's documentation says:
   - when the sandbox can't start, for example with `bubblewrap` or `socat` missing on Linux, commands run **unsandboxed** unless `sandbox.failIfUnavailable` is `true`; the default is `false` ([settings reference](https://code.claude.com/docs/en/settings-reference#sandbox-failifunavailable), [set-up](https://code.claude.com/docs/en/sandbox-setup#require-a-working-sandbox));
   - a session in an Anthropic-hosted environment "can start anyway and doesn't enforce your `sandbox` rules", even with that key on. §1 says project config works in a single-repository cloud session. That holds for ask and deny rules, not for the sandbox;
   - a blocked command can be retried outside the sandbox, after approval, unless `allowUnsandboxedCommands` is `false`;
   - `-p` runs skip a broken settings file, including its permission and sandbox rules, and carry on ([settings](https://code.claude.com/docs/en/settings#fix-a-broken-settings-file)).

   The guard compares the file's text, so it stays green in every one of these cases. That conflicts with "missing config is not default-allow" (`core/process/fail-loud-and-observability.md:10`) and with §4, which cites the sandbox as a mitigation for secrets.

   **Condition:** D1 states the choice for `failIfUnavailable` and `allowUnsandboxedCommands`, and the cost: with the first on, a session on a machine without the sandbox won't start. The floor in `guard:agent-limits` includes the chosen values and fails on a file that doesn't parse or breaks the platform's schema. The README table has separate columns for ask/deny rules and for the sandbox, with "not enforced" for hosted cloud sessions. The hand check runs a command the sandbox must block on each surface. Test: guard fixtures with each value missing, and with malformed JSON.

6. **SRE-06: Nothing notices when production access is left on (§2 rule 1, §8).** Reach is "the only layer that works on every surface", and it depends on the owner switching a connection off after every release. The only check is by hand, "repeated each major release" (§8). One forgotten switch leaves every later session, including unattended ones, able to change production for months. No release, migration or incident procedure on this branch contains a switch-off step. An incident also needs access quickly, and the ADR doesn't say how that is given and taken back.

   **Condition:**
   - The release, apply-migration and production-incident procedures each open with what to switch on and close with the switch-off, checked from a fresh session and recorded in the release or incident record. The work isn't finished until that line is filled.
   - The status report names production access as on, off or not checked, with the date last checked. "Not checked" is never shown as off.
   - Unattended and scheduled sessions never have a production connection, even during a release window.
   - An incident can be diagnosed with read-only access and the live-site check, so waiting for the switch doesn't delay triage.

   Test: a self-test check that the three procedures contain both steps; a hand check after the first release that uses them.

## B. Should fix

1. **SRE-07: A change only to an AI adapter gets the quick self-test (§2 rules 2 and 9).** `scripts/check-scope.sh:11` lists `adapters/stack/` and `adapters/common/`, not `adapters/ai/`. Reproduced: a commit adding `adapters/ai/claude/files.json` returns `quick`, so `guard:scaffold` and `guard:upgrade`, which rule 2 relies on, don't run until Release. Once the script is read from the base, a pull request can't fix this for itself. Step 1 of §10 should add `adapters/ai/`, before step 2 needs it. If the base has no script or it fails, the answer must be `full`. The files.json completeness check (`scripts/selftest.sh`, step 3) also loops over stacks only. Test: scope fixtures for an AI-only change and a missing base script.

2. **SRE-08: "Waits or is refused" isn't a safe end state for an unattended session (§6).** The standard says every wait has a hard limit and every pause names what clears it (`fail-loud-and-observability.md:20-21`). A session waiting overnight on an ask rule is silent. The documentation offers `permissions.denyInsteadOfPrompting` for unattended runs, but only from user or managed settings, so the shipped project file can't set it ([permissions](https://code.claude.com/docs/en/permissions)). Say that unattended runs refuse rather than wait, how each adapter sets that up, and that the run ends with a visible "blocked on" message.

3. **SRE-09: The cost and the "one API call" are understated (§6, §9).** The check must also run on each push, because the paths change, and `edited` fires on drafts too. The adapter counts even an early stop as "about a billed minute" (`ci-and-cost.md:35`). Ten pushes and ten body edits on one pull request is about 20 minutes, not "one short run". The body and draft state are one call; the paths and line counts need a checkout or more calls. Restate the cost, cancel superseded record runs, and use a shallow checkout for the diff so a long file list can't be cut short. "A failed call fails the job" is right, but add one capped retry: without it, a brief code-host fault blocks every merge.

4. **SRE-10: An expired toggle blocks an urgent forward fix (§2 rule 7).** Release fails on a past-due item unless the commit was released before (`ops-check.mjs:68`). A rollback passes; a new hotfix doesn't. State the way out: a new expiry in `docs/flags.md`, approved by the owner. That file isn't in any stack's `controlFiles`, so an agent can also extend an expiry alone; add it. State too that agent-bot and python-service have no Health or Release, so there the guard only warns (`adapter.json`, `guard:dated`, `warnOnly`). "Then fails" is wrong for two of three stacks.

5. **SRE-11: The self-test has a lower ceiling than its timeout shows.** Check runs on `ubuntu-slim` with `timeout-minutes: 25` (`check.yml:33-34`), but that runner stops every job at 15 minutes ([GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)). The full self-test took 3 min 40 s here on 4 cores; the slim runner has 1. Scaffolding every AI adapter on every stack and profile would triple nine scaffolds to 27. Scaffold each AI adapter once, as rule 2's words allow, and set the timeout to 15 or less so it's true.

6. **SRE-12: Property tests have no limit (§2 rule 8).** This is the live half of ADR-0001's SRE-10, since D3 defers mutation testing. Random input in the required check needs a fixed case count, a time limit and a printed seed. Otherwise it fails now and then with nothing to reproduce, and the standard says not to re-run to see if it passes (`ci-standard.md:39`).

7. **SRE-13: The sandbox off switch exists only on the owner's machine (§6).** `.claude/settings.local.json` isn't read in a cloud session ([settings](https://code.claude.com/docs/en/settings#settings-in-cloud-sessions)). For a bad ask or deny rule, local settings can't remove a project rule at all, because the lists merge. Name the real way out for each: a pull request, reviewed by the owner. Ship a tested list of hosts the project's own check needs, so the first run of each stack's check works.

## C. Nice to have

1. **SRE-14:** The shipped templates break rule 9 today. All three `ci.yml` check jobs check out without `persist-credentials: false` (`cloudflare-supabase` `ci.yml:57`, the other two `:47`), and `release.yml:104` has `${{ github.repository }}` inside `run:`. Fix them in step 1, before a new scaffold sets the key.
2. **SRE-15:** With immutable releases on, a bad playbook release can't have an asset replaced. Say in §6 that the fix is always a new patch version.
3. A project with its own `.claude/settings.json` shows "new upstream, path taken" (`playbook-drift.mjs:100`), which doesn't count as pending (`:152`). `guard:agent-limits` would then fail with no merge offered. Its message should name the missing rules to add.

## D. What's good and should stay

- Reach first, and the plain statement that config isn't a security boundary.
- Depth from the changed paths, never from the body, and the body treated as a claim.
- A failed API call fails the job, rather than passing it.
- Toggles reuse the dated-guard pattern, so an expired one never blocks staging or a rollback.
- Building and attesting in separate jobs is real (`release.yml:79-172`), and older `.skill` files stay installable. ADR-0001's SRE-12 is answered.
- Deferring mutation testing (D3) answers the mutation half of ADR-0001's SRE-10.

## E. Claims in the design that are wrong against the code

| Claim (§) | What the code or platform does | Evidence |
|---|---|---|
| Reverting the upgrade pull request rolls back (§6) | The opt-in guard fails, with the key kept or removed | `playbook-guards.mjs:42,69`, reproduced |
| New guards wait for an opt-in (§1) | The `id-token` case doesn't | §2 rule 9 |
| Project config works in a single-repository cloud session (§1) | Not the sandbox, in Anthropic-hosted environments | Settings reference, `sandbox.failIfUnavailable` |
| One short run per ready pull request and per body edit (§9) | Also each push, and edits on drafts | `ci-and-cost.md:35`; rule 5's depth from paths |
| An expired toggle fails in Health and at Release (rule 7) | Two of three stacks have neither | `adapter.json`, `guard:dated` |
| `guard:scaffold` covers AI adapters (rule 2) | An AI-only change runs the quick checks | `scripts/check-scope.sh:11`, reproduced |
