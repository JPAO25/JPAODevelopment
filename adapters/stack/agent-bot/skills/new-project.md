# Agent or bot: the new-project steps

How the **new-project** skill is carried out for a scheduled bot. The skill's `SKILL.md` holds the stack-free steps.

## Day 0: the repo

```sh
./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> \
  [--profile lightweight|standard|advanced] [--description "One line."]
```

It scaffolds, writes the SBOM, runs `npm run check` (every check passes on a fresh scaffold), and lists the placeholders left to fill. An existing repository is brought in with `node scaffold.mjs <repo> --adopt …`, as on the other stacks.

Then:
1. Replace the example source in `config/sources.json` with the real ones, each after a supplier assessment and the owner's approval (security baseline rule 34).
2. Extend `cleanItem` in `src/guard.mjs` to the fields the sources really have, with a hostile-input test for each.
3. Set the budgets in `config/environments.json` from one measured staging run, with headroom.
4. Run `node src/bot.mjs --env staging --dry-run`, read its output, then commit.

## Day 1: GitHub (owner)

1. Create the repository and push `main`.
2. The "Protect main" ruleset: require a pull request and the `check` status, and block force pushes.
3. **Agents can't approve their own gates** (the playbook's playbook-versions standard, "Opt-ins and control files"):
   - the agent works as its own GitHub account or App, with write access but not admin, and no bypass on any ruleset;
   - "Protect main" also requires review from code owners, dismisses stale approvals when new commits are pushed, and requires approval of the most recent push. `.github/CODEOWNERS` lists the control files, so the owner approves every change to a guard, a workflow or a record a gate reads, then merges;
   - a ruleset **"Protect release tags"** on `refs/tags/v*`: restrict creation, update and deletion, and let only the owner's admin role bypass, because on this stack the owner tags each release;
   - the agent's environment holds no production key (only the owner starts a production run, so the agent needs none), no `BOT_PRIVATE_KEY` and no publish secret;
   - check by hand once, and record the date in `docs/decisions.md`: the agent's identity is refused a merge with no approval, refused after pushing one commit past the owner's approval, and refused a `v*` tag push.
4. Settings → Actions: workflow permissions read-only. In a public repository, also turn on private vulnerability reporting (Settings → Advanced Security), which `SECURITY.md` points to. A private one doesn\'t have it: there, the file asks people to contact the owner first.
5. An Actions variable `KILL_SWITCH` set to `off`. Setting it to `on` stops every run (`docs/runbooks/kill-switch.md`).
6. **An environment `production`, made before the first production run** (a run that names a missing environment creates it with no protection): you as required reviewer, "Allow administrators to bypass" off, and `main` as its only branch. Every production run then waits for you to approve it. Leave "Prevent self-review" off, or you couldn't approve the runs you start. Approve or cancel a waiting run before starting another: a third one replaces the second. **Put every production secret in this environment, never at repository level:** a branch can carry its own `run.yml` without the owner check, and this environment, open only to `main`, is what keeps the secrets from it. A private repository on the Free plan has no environments at all: make it public or upgrade before giving the bot a production secret. Required reviewers need a public repository or an Enterprise plan ([GitHub's page](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)); without them, `main`'s workflow still refuses a run you didn't start, or that someone else re-ran. In an organization's repository, put your own login in that step's `OWNER`. That check knows only the account, so an agent that works under yours isn't stopped by it.
7. A dependable clock that starts the Run workflow through the API, or start it by hand until there is one. For production it uses your own credential, kept in the clock and nowhere an agent can read. **With the required reviewer on, clocked production runs wait for you too.** Letting them run unattended is your decision: take the reviewer off, and record it in `docs/decisions.md`.
8. If the project publishes data: a data gate in a protected `publish` environment that only `main` may use (the playbook's untrusted-data-pipeline runbook).
