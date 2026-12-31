# Agent or bot: the new-project steps

How the **new-project** skill is carried out for a scheduled bot. The skill's `SKILL.md` holds the stack-free steps.

## Day 0: the repo

```sh
./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> \
  [--profile lightweight|standard|advanced] [--ai claude|codex|generic] [--description "One line."]
```

`--ai` is the platform whose agents work in the repository (default `claude`). It brings that platform's settings, which limit what an agent runs and reads: `adapters/ai/<platform>/README.md` in the playbook says where they apply and what to set up on each computer. With `--adopt`, the settings arrive only once `agentLimits` is set and the upgrade has run.

It scaffolds, writes the SBOM, runs `npm run check` (every check passes on a fresh scaffold), and lists the placeholders left to fill. An existing repository is brought in with `node scaffold.mjs <repo> --adopt …`, as on the other stacks.

Then:
1. Replace the example source in `config/sources.json` with the real ones, each after a supplier assessment and the owner's approval (security baseline rule 34).
2. Extend `cleanItem` in `src/guard.mjs` to the fields the sources really have, with a hostile-input test for each.
3. Set the budgets in `config/environments.json` from one measured staging run, with headroom.
4. Have the owner add each approved source's host to the agent's allowed hosts (the AI adapter's `README.md`), or run the next step outside an agent session. Run `node src/bot.mjs --env staging --dry-run`, read its output, then commit.

## Day 1: GitHub (owner)

1. Create the repository and push `main`.
2. The "Protect main" ruleset, set to Active (a new one starts disabled) and covering the default branch, `main`: require a pull request and the `check` status, and block force pushes and deletions.
3. **Agents can't approve their own gates** (the playbook's playbook-versions standard, "Opt-ins and control files"):
   - the agent works as its own GitHub account or App, with write access but not admin, and no bypass on any ruleset;
   - "Protect main" also requires 1 approval and review from code owners, dismisses stale approvals when new commits are pushed, and requires approval of the most recent push. `.github/CODEOWNERS` lists the control files, so the owner approves every change to a guard, a workflow or a record a gate reads, then merges;
   - an active ruleset **"Protect release tags"** on `refs/tags/v*`: restrict creation, update and deletion, and let only the owner's admin role bypass, because on this stack the owner tags each release;
   - the agent's environment holds no production key (only the owner starts a production run, so the agent needs none), no `BOT_PRIVATE_KEY` and no publish secret;
   - **what the agent's own sessions may connect to:** only what the task needs. This stack has no database or hosting of its own, so there is no production connection to keep on. For each outside service the bot uses, ask in its supplier assessment how a key is limited to test data (**staging only**) and to reading (**read-only**). If the supplier offers neither, no session gets a key. Where sessions share connections, as in some hosted projects, you set them by hand for the whole account;
   - **a read-only production connection may stay on** only where the supplier itself refuses a write. Any session can then read what it reaches, users' data included, and send it out. What it returns is untrusted data;
   - **If the agent has to work under your own account** (some hosted sessions do): the code host can't tell the two of you apart. Only an instruction then stops it merging, tagging a release or starting a production run, and the ruleset can't ask for your approval, because nobody can approve their own pull request. Add this to `docs/security/risk-register.md`, with your reason and today's date, and accept it again with a fresh reason every 30 days, or give the agent its own account: `| R-NN | The agent acts as the owner's code-host account: only an instruction stops a merge, a release tag or a production run | A01:2025 | High | **Accepted** | — | — | <today> | <at most 30 days on> | <why, and what limits it> |`. The check warns before it expires and after it;
   - check by hand once, and record the date in `docs/decisions.md`: the agent's identity is refused a merge with no approval, refused after pushing one commit past the owner's approval, and refused a `v*` tag push.
4. Settings → Actions: workflow permissions read-only. In a public repository, also turn on private vulnerability reporting (Settings → Advanced Security), which `SECURITY.md` points to. A private one doesn't have it: there, the file asks people to contact the owner first.
5. An Actions variable `KILL_SWITCH` set to `off`. Setting it to `on` stops every run (`docs/runbooks/kill-switch.md`).
6. **An environment `production`, made before the first production run** (a run that names a missing environment creates it with no protection): you as required reviewer, "Allow administrators to bypass" off, and `main` as its only branch. Every production run then waits for you to approve it. Leave "Prevent self-review" off, or you couldn't approve the runs you start. Approve or cancel a waiting run before starting another: a third one replaces the second. **Put every production secret in this environment, never at repository level:** a branch can carry its own `run.yml` without the owner check, and this environment, open only to `main`, is what keeps the secrets from it. A private repository on the Free plan has no environments at all: make it public or upgrade before giving the bot a production secret. Required reviewers need a public repository or an Enterprise plan ([GitHub's page](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)); without them, `main`'s workflow still refuses a run you didn't start, or that someone else re-ran. In an organization's repository, put your own login in that step's `OWNER`. That check knows only the account, so an agent that works under yours isn't stopped by it.
7. A dependable clock that starts the Run workflow through the API, or start it by hand until there is one. For production it uses your own credential, kept in the clock and nowhere an agent can read. **With the required reviewer on, clocked production runs wait for you too.** Letting them run unattended is your decision: take the reviewer off, and record it in `docs/decisions.md`.
8. If the project publishes data: a data gate in a protected `publish` environment that only `main` may use (the playbook's untrusted-data-pipeline runbook).
9. **Turn on the comparison of these settings,** as the last step, once every ruleset exists:
   - compare `config/platform.json` with what you set. It ships with the values on this page; if yours differ on purpose, such as no required approval because the agent works under your account, change the file;
   - run `GH_TOKEN=$(gh auth token) node scripts/platform-drift.mjs --compare`. It names each difference;
   - check each setting in the file's `byHand` list yourself: a read-only token can't see these. Remove an entry your repository or plan doesn't have, such as private vulnerability reporting in a private repository. Tell the agent which ones you found right, and it writes today's date on them. Check them again at least every 92 days;
   - the agent sets `"platformDrift": true` in `.playbook.json`'s `optIns`, and puts it all in one pull request that you approve: these are control files, and you can't approve your own pull request. From then on each pull request compares the settings. To change one on purpose: change it, merge the matching file, then update the other open branches;
   - **a private repository on the Free plan has no rulesets**, so nothing protects `main`. Upgrade, or add a risk to `docs/security/risk-register.md` and an exception for `platform.rulesets` whose reason names that risk.
