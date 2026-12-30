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
   - the agent's environment holds no production key (the owner or the clock starts each production run, so the agent needs none. The Run workflow doesn't refuse others: this is a rule, not a block), no `BOT_PRIVATE_KEY` and no publish secret;
   - check by hand once, and record the date in `docs/decisions.md`: the agent's identity is refused a merge with no approval, refused after pushing one commit past the owner's approval, and refused a `v*` tag push.
4. Settings → Actions: workflow permissions read-only.
5. An Actions variable `KILL_SWITCH` set to `off`. Setting it to `on` stops every run (`docs/runbooks/kill-switch.md`).
6. A dependable clock that starts the Run workflow through the API, or start it by hand until there is one.
7. If the project publishes data: a data gate in a protected `publish` environment that only `main` may use (the playbook's untrusted-data-pipeline runbook).
