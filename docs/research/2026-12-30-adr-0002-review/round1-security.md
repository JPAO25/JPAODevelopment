# Security review: ADR-0002, agent limits in code (branch `claude/adr-0002-agent-limits`, commit `258b2b3`)

Round 1, blind. A paper review: nothing live was touched. One local test ran in a throwaway folder (SEC-04). Every other attack is **reasoned**, not run. Vendor pages were read 2026-12-30; some came back as summaries or cut short, and the affected claims say so.

## Verdict: go, with conditions

The shape is right. Reach comes before config, the config is never called a boundary, and the ADR says plainly that repository config doesn't apply in project threads. The documentation supports that. Five gaps block it as written:

- Layer 1 looks at database and hosting connections, and misses the agent's code-host identity, which can press Release (SEC-01).
- "Switch production on for a release" isn't scoped to one session, and staging and production can share one connection (SEC-02).
- The config floor misses the settings that would switch the limits off (SEC-03).
- The workflow guard being extended passes files it can't read, and `write-all` (SEC-04).
- The attestation check, as described, would accept a build from an unreviewed branch (SEC-05).

Each fix is a change to the rule's text plus a fixture or a hand check. None changes the chosen option.

## A. Blocking issues

1. **SEC-01: The agent's code-host identity can reach production, and layer 1 doesn't count it (§2 rule 1; §4 row 1).**
   - A project's Release accepts a run when `github.actor` is the repository owner, the ref is `main` and the word is `release` (`adapters/stack/cloudflare-supabase/templates/github/workflows/release.yml:55-64`). The word is printed in the workflow, so the actor is the only real check.
   - In Anthropic-hosted cloud sessions, GitHub API requests "go out with your real credentials substituted", and the proxy "doesn't limit which branches a push can update" ([cloud environments, GitHub proxy](https://code.claude.com/docs/en/cloud-environments#github-proxy)). Auto-fix replies "are posted using your GitHub account" ([cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web)). If the owner connected their own account, the agent is the owner to GitHub.
   - Path: hostile text → agent in a project thread → merge, or dispatch Release with `confirm=release` → production. The "ask" on starting a release workflow (ADR:55) is layer 2, which doesn't apply there. Code-owner review doesn't separate two parties who share one account.
   - ADR-0001 rule 11 asks for a separate agent identity, but its hand check is still pending (`docs/adr/delivery-record.md:9`, checklists A to C "Not yet"). ADR-0002 relies on it (ADR:48) without saying so.
   - Not established: whether the connected app's token carries the permission to dispatch a workflow. The hand check below settles it.

   **Condition:** rule 1 names the code-host identity as a production credential. On every surface the agent acts as an account that isn't the owner's and has no bypass. Where a surface can only act as the owner, its row in the README table says "not protected", and accepting that goes to the owner in §13 with an expiry (baseline rule 24). **Test:** in the throwaway repository, from a session on each surface, dispatching Release, merging without approval and approving a control-file change are each refused. Checklist A passes before ADR-0002 is Verified.

2. **SEC-02: "Not connected" isn't achievable or bounded as described (§2 rule 1; §9 "Naming matters").**
   - **Shared connection.** Supabase's server reaches every project unless scoped: "If no project is selected, all projects will be accessible" ([Supabase MCP](https://supabase.com/docs/guides/ai-tools/mcp)). On this stack, staging and production are also two Workers under one domain in one config (`adapters/stack/cloudflare-supabase/templates/wrangler.jsonc`; `skills/new-project.md`, "Day 1: Cloudflare"). A connection kept for staging work can therefore change production. No tool has `production` in its connection's name, so rule 3's match never fires. The ADR admits the naming limit (ADR:134) but not that one connection can hold both.
   - **The switch is wider than the release.** Cloud threads get their tools from the connectors on the owner's account. A running thread "picks up a connector you add or reconnect after the next message", and turning one off is saved "as your account default" ([projects](https://code.claude.com/docs/en/claude-projects#get-skills-plugins-connectors-and-tools-into-threads)). So production switched on for one release can reach parallel threads, including one reading untrusted pages. The ADR doesn't mention this.
   - **The docs say the opposite.** `adapters/ai/claude/README.md:28` recommends connecting Supabase and Cloudflare, and `new-project.md` ("Day 1: Supabase", step 2) has the agent apply SQL to both databases. §10 plans no change to either.

   **Condition:** rule 1 says:
   - the everyday connection is scoped to the staging project by the supplier (project reference or scoped token), not by its name;
   - where the supplier can't separate them, as with one hosting account, the everyday session has no write connection at all;
   - production is switched on for one named session, with no other thread or scheduled task running, and that session reads no outside content;
   - switching off is a step in the **release** skill, followed by a check from a fresh session.

   Step 2 of the plan corrects the README and `new-project.md`. **Test:** the hand check has three parts: a fresh session can't list or change production; a second open session can't either while the switch is on; and the first check repeats after switching off, at every release, not only every major one (ADR:127).

3. **SEC-03: The guard's floor can pass a config whose limits are off (§2 rule 3; §4 row 3).** The guard fails only if a rule is missing or an allow rule names a production connection (ADR:58). Each of these leaves the floor intact:

   | Change to the config | Effect | Source |
   |---|---|---|
   | `sandbox.enabled: false`, broad `excludedCommands`, `allowedDomains` or `allowWrite` | Sandbox off or widened. A project file can set all of them | [settings reference](https://code.claude.com/docs/en/settings-reference) |
   | `allowUnsandboxedCommands` left at its default | Claude may retry outside the sandbox; an allow rule or auto mode's classifier can approve that with no prompt | [sandbox setup](https://code.claude.com/docs/en/sandbox-setup) |
   | `failIfUnavailable` left at its default | Where the sandbox can't start (no bubblewrap on Linux), commands run unsandboxed | same page |
   | A `PermissionRequest` hook | It can approve a call that matches an ask rule | [settings reference, `permissions.ask`](https://code.claude.com/docs/en/settings-reference#permissions-ask) |
   | A server in `.mcp.json` | Runs outside the sandbox; a single-repository cloud session loads it without asking | [sandbox reference](https://code.claude.com/docs/en/sandbox-reference#what-runs-outside-the-sandbox), [MCP](https://code.claude.com/docs/en/mcp) |

   An uncommitted `.claude/settings.local.json` also outranks the shared file, and §6 offers it as the off switch. Writes to `.claude` are prompted in manual mode, but in auto mode the classifier decides ([permission modes](https://code.claude.com/docs/en/permission-modes)), so the agent may be able to use that switch itself.

   **Condition:** the guard checks effective values, not only that rules are present:
   - `sandbox.enabled: true` and `allowUnsandboxedCommands: false`, if D1 is (a);
   - every `excludedCommands`, `allowedDomains`, `allowWrite`, `allow`, hook and `.mcp.json` entry is on a reviewed list in the project config;
   - `failIfUnavailable` is set, or the README table says on which surfaces the sandbox silently doesn't run;
   - the shipped config denies agent edits to `.claude/settings*.json`.

   **Tests:** one failing fixture per table row, and one for a missing floor rule.

4. **SEC-04: The workflow guard rule 9 extends passes what it can't read (§2 rule 9; §4 row 5).** I ran the shipped `workflows.test.mjs` in a scratch folder against three bad workflows. Every per-file test passed (**run**):

   | Workflow | Why it passed |
   |---|---|
   | A pull-request job indented four spaces, with `contents: write`, a secret and no timeout | `jobs()` recognises only two-space keys (`workflows.test.mjs:21-31`). It finds no jobs, so every per-job check loops over nothing. The Python guard has the same reader (`python-service/templates/tests/test_workflows.py:19-31`) |
   | A pull-request job with `permissions: write-all` | The check looks for the text `contents: write` (`:59`). Rule 9's `id-token: write` check would miss it too: `write-all` grants write to every available permission ([workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)) |
   | A job on `issue_comment` with `contents: write` | Only `pull_request_target` is banned (`:54`), and the powerful-job check runs only for `pull_request` (`:57`) |

   Rule 9 also covers `run:` only. An expression inside an action's script input, such as `actions/github-script`, is the same injection.

   **Condition:** the guard fails on any workflow it can't fully read: no jobs found, unexpected indentation or flow style. It treats `write-all` as every write permission, at the top and in a job. It applies the powerful-job check to every trigger an outsider can cause (`issue_comment`, `issues`, `workflow_run`, `discussion`). It checks expressions in script inputs as well as `run:`. **Tests:** the three workflows above and a `github-script` case, in both the Node and Python guards and in `guard:own-workflows`.

5. **SEC-05: The verify command, as described, accepts a build from any branch (§2 rule 10; §4 row 6).**
   - The ADR's command names "this repository and its Release workflow" (ADR:78). It doesn't name the branch.
   - The playbook's `release` job grants itself `id-token`, `attestations` and `contents: write`, with no protected environment (`.github/workflows/release.yml:144-152`). Its owner check is an `if:` in the same file. Someone with push access can edit that file on a branch, dispatch it from there and get an attestation from the same workflow path, before any review.
   - `BOOTSTRAP.md:17-19` already pins this for `jpao` with `--source-ref refs/heads/main --deny-self-hosted-runners`. [gh's manual](https://cli.github.com/manual/gh_attestation_verify) describes `--source-ref` as the flag that enforces the git ref.
   - The same branch run holds `contents: write`, so it could publish or replace a release that isn't immutable.

   **Condition:** rule 10 gives the full command with `--signer-workflow`, `--source-ref refs/heads/main` and `--deny-self-hosted-runners`. The attesting job runs in an environment limited to `main`. **Tests:** `guard:own-workflows` fails if that environment is missing. A self-test check fails if the README's command lacks any of the three flags. By hand: an asset attested from a branch in the throwaway repository is refused.

## B. Should fix

6. **SEC-06: Hostile text has no row of its own (§4).** ADR-0001's threat model left "the full control" for goal hijack to ADR-0002 (`docs/adr/0001-sdlc-practices-from-five-role-review.md`, §4, "The agent's own goal"). Here ASI01 is a word in row 1. Nothing says what limits an agent already steered by an issue, a page or a database row. Connectors, WebFetch and local MCP servers all run outside the sandbox ([sandbox reference](https://code.claude.com/docs/en/sandbox-reference#what-runs-outside-the-sandbox)), so a mail or chat connector is a way out that no layer covers. **Condition:** add the row, with the residual stated: layer 1 and the code host limit the damage, and nothing here stops the steering. Add outbound connectors to rule 1's "only what the task needs".

7. **SEC-07: Secrets outside `.env` and key files stay readable (§2 rule 3; §4 row 2).** Sandboxed commands can still read Claude Code's environment variables, including an exported `GITHUB_TOKEN`, and npm, GitHub CLI, Docker and Kubernetes credentials ([sandbox reference](https://code.claude.com/docs/en/sandbox-reference#default-access-for-sandboxed-commands)). A Read deny doesn't stop a script that opens the file itself, or `grep -r` ([permissions](https://code.claude.com/docs/en/permissions)). In a cloud environment, commands can read ordinary environment variables ([cloud environments](https://code.claude.com/docs/en/cloud-environments#set-environment-variables)). **Condition:** ship `sandbox.credentials` denials for those files and the usual token variables. The README says no production secret goes in an environment variable. Row 2 states the residual without the sandbox.

8. **SEC-08: The pull-request record can be stale, or never required (§2 rule 5).** The ADR admits the body is a claim. It doesn't cover these:
   - A review of commit A still counts after commit B is pushed. The code-review skill requires the reviewed commit and a new review for later changes (§7); the check doesn't ask for either.
   - "Block" (D2) works only if the ruleset requires the new job. A skipped required check counts as passed (`workflows.test.mjs:82-84`).
   - The paths that mean high are narrower than the skill's High row, which adds access, secrets, money, personal data and public interfaces. A change to an edge function's permission check would rate as ordinary.
   - P-3's "a PR that removes a test says so" is dropped without a word.

   **Condition:** the record names the reviewed commit, and the job fails if a non-documentation file changed after it. The job runs as an unconditional step of the required job, or the `new-project` checklist adds it to the ruleset. Each stack lists its access and interface paths, and the output says "at least high" or "no high path found", never "low risk". The body is never echoed into the summary. Restore the removed-test line. Fixtures for each.

9. **SEC-09: The new files and guards aren't wired into the existing protections (§2 rules 2, 3, 5).** `CONTROL_FILES` and `MUST_RUN` are fixed per-stack lists (`playbook-guards.mjs:18-24`, `workflows.test.mjs:157`). The ADR calls the AI files control files but doesn't say how an AI adapter adds to either list. Without that, CODEOWNERS and the summary miss them, and a project's `check` script can drop the guard. **Condition:** AI adapters declare control files the way stacks do, `.claude/`, `.codex/`, `.mcp.json` and `AGENTS.md` among them. `guard:agent-limits` joins `MUST_RUN`, and so can't be quarantined. A fixture fails when a CODEOWNERS line for one is missing.

10. **SEC-10: Unattested old files are a downgrade path (§2 rule 10).** Files from before attestation "stay installable", so a tampered file only has to claim an old version. **Condition:** commit the SHA-256 of each earlier `.skill` asset, and have the README check old files against that list. The README also says what immutable releases cover for releases published earlier; GitHub's page doesn't say whether the setting is retroactive ([immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases)).

11. **SEC-11: The model-feature standard covers output, not input (§2 rule 4).** Baseline rule 21 points to the OWASP LLM list. The rule leaves out text that reaches the model from users or pages, secrets and other users' data in the prompt, and a person's yes before an action that can't be undone (baseline rules 16, 35 and 36). **Condition:** add those three lines, and hostile inputs to the evaluation set.

12. **SEC-12: The ADR doesn't show its answers to the carried findings (REQ-002 AC-2).** No table maps them, and SEC-06, SEC-08, SEC-10, SEC-E4 and SEC-E5 are never named. **Condition:** add the mapping. My reading:

    | Carried | Answered? |
    |---|---|
    | SEC-05 (threat model rows, the `.skill` row's test) | In part: the `.skill` row exists, and its test needs SEC-05 here. The hostile-text row is missing (SEC-06) |
    | SEC-06 (sandbox config can't be checked) | In part: it's decided, a control file, and generic says what holds instead. The floor is too thin (SEC-03) |
    | SEC-07 (`.skill` supply chain) | In part: the split build is real (`release.yml:79-172`). The verify step needs SEC-05 here |
    | SEC-08 (the playbook's own workflows) | Yes in design: rule 9, with `check-scope.sh` taken from the base. It inherits SEC-04 |
    | SEC-09 (quarantine and RLS guards) | Not in REQ-002's carried list. The quarantine half is built (`tests/quarantine.mjs:7-8`); I didn't re-test the RLS guard |
    | SEC-10 (self-attested body) | Yes on its four points. New gaps in SEC-08 |
    | SEC-E4 (verify before installing) | Yes: now a step the owner takes |
    | SEC-E5 ("no merge" from config) | Yes in text: it comes from the code host. True only with a separate identity (SEC-01) |

## C. Nice to have

13. **SEC-13: Codex parity isn't shown (§2 rule 3).** Codex rules match command prefixes, and its permission profiles don't cover MCP servers. The approval settings I could read are per app or per tool; I found no match on part of a name, though the page's MCP section was cut off. Denying `.env` reads needs permission profiles, which are in beta and ignored if `sandbox_mode` is set anywhere ([rules](https://learn.chatgpt.com/docs/agent-configuration/rules), [permissions](https://learn.chatgpt.com/docs/permissions), [reference](https://learn.chatgpt.com/docs/config-file/config-reference)). Give Codex its own floor, and list what it can't express.
14. **SEC-14: Projects run their own `check-scope.sh` too** (`cloudflare-supabase/templates/github/workflows/ci.yml:71`). It's a control file, so the owner sees a change, but the base's copy is as cheap there as in the playbook.
15. **SEC-15: The `id-token` check doesn't wait for the opt-in** (ADR:77 covers only the first two). A project that already deploys with OIDC would fail on upgrade, against ADR-0001 rule 3. Warn until the opt-in.

## Attacks on paper: what the ADR admits

| Attack | What stops it | Admitted? |
|---|---|---|
| **Production** with a connected credential | Nothing | Yes (ADR:84) |
| Production through a connection not named `production` | Nothing in layer 2 | Yes (ADR:134) |
| Production through a "staging" connection that covers both | Nothing | **No** (SEC-02) |
| Production from a parallel thread during a release | Nothing | **No** (SEC-02) |
| Production by dispatching Release as the owner | Only a separate identity | **No** (SEC-01) |
| **Secret** read by a script or from the environment | The sandbox, for some files | **No** (SEC-07) |
| Secret sent out through a connector or WebFetch | Nothing | **No** (SEC-06) |
| **Loosen limits** by a respelled command | Not a boundary | Yes (ADR:19, 47) |
| Loosen limits in the shared config | Owner's review, if the identity is separate | In part; the floor misses it (SEC-03) |
| Loosen limits in the local file | A prompt, or the classifier in auto mode | **No**; offered as a feature (SEC-03) |
| **Fake a review** by writing one | Nothing | Yes (ADR:66, 106) |
| Reuse an old review after a new push | Nothing | **No** (SEC-08) |
| **Inject into a workflow** through `run:` | Rule 9 | Covered |
| Inject through a script input, `write-all` or an unreadable file | Nothing | **No** (SEC-04) |
| **Tampered `.skill`** swapped into a release | Attestation, immutable releases | Covered |
| `.skill` attested from a branch, or posing as an old version | Nothing | **No** (SEC-05, SEC-10) |

## D. What's good and should stay

- Three layers with reach first, and the plain statement that config isn't a boundary.
- Saying which surfaces ignore the config. The settings, projects and cloud pages all confirm it.
- Ask rules for production tools on Claude. A pattern like `mcp__*production*` is valid in ask and deny, a matching ask beats an allow, and it still prompts in `bypassPermissions` ([permissions](https://code.claude.com/docs/en/permissions), [permission modes](https://code.claude.com/docs/en/permission-modes)).
- Depth from paths, never from the body, and the body read from the API in a job with no secrets.
- The split between the read-only build and the attesting job, and a guard that keeps it.
- No owner key, no managed layer, and no hook engine to maintain.
- D1 (a). The sandbox is the only shipped part that limits what a script does. It needs SEC-03's settings to mean that.

## E. Claims in the design that are wrong against the code or the documentation

| Claim (§) | What's true | Evidence |
|---|---|---|
| Reach "is the only layer that works on every surface" (§2 rule 1) | The code host's rules also apply whatever the surface, if the agent's identity isn't the owner's | GitHub proxy section: use "branch protection rules or rulesets on GitHub" |
| "New network hosts ask" (§2 rule 3) | Only in manual and `acceptEdits` modes. In auto mode, which project threads use when available, the classifier decides or the host is blocked; `dontAsk` blocks; `bypassPermissions` connects | [Sandbox reference, by permission mode](https://code.claude.com/docs/en/sandbox-reference#hosts-outside-your-allowed-domains) |
| The guard and control files stop the agent loosening its rules (§4 row 3) | The described floor passes a config with the sandbox off, and never sees the local file | SEC-03 |
| Rule 9 stops workflows being "turned against the project" (§2) | The guard it extends passes three bad workflows | SEC-04, run |
| "No new host, secret or public access" (§4) | True of what ships. The production switch adds access during every release, and it isn't in the threat model | SEC-02 |

**Not checked:** pull request #70's text; Codex on a live install; whether a hook script "fails open by default" (§3, option D); how a connector's display name becomes a tool name.
