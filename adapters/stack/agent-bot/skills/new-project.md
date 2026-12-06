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
3. Settings → Actions: workflow permissions read-only.
4. An Actions variable `KILL_SWITCH` set to `off`. Setting it to `on` stops every run (`docs/runbooks/kill-switch.md`).
5. A dependable clock that starts the Run workflow through the API, or start it by hand until there is one.
6. If the project publishes data: a data gate in a protected `publish` environment that only `main` may use (the playbook's untrusted-data-pipeline runbook).
