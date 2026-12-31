# Python service: the new-project steps

How the **new-project** skill is carried out for a Python service. The skill's `SKILL.md` holds the stack-free steps.

## Day 0: the repo

```sh
./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> \
  [--profile lightweight|standard|advanced] [--ai claude|codex|generic] [--description "One line."]
```

`--ai` is the platform whose agents work in the repository (default `claude`). It brings that platform's settings, which limit what an agent runs and reads: `adapters/ai/<platform>/README.md` in the playbook says where they apply and what to set up on each computer. With `--adopt`, the settings arrive only once `agentLimits` is set and the upgrade has run.

It scaffolds, writes the SBOM, runs `bash scripts/check.sh` (every check passes on a fresh scaffold), and lists the placeholders left to fill. An existing repository is brought in with `node scaffold.mjs <repo> --adopt …`.

Then write the first endpoint's contract in `docs/architecture/overview.md`, the charter and REQ-001, and commit.

## Day 1: GitHub and the host (owner)

1. Create the repository and push `main`; the "Protect main" ruleset, set to Active (a new one starts disabled) and covering the default branch, `main`, requires a pull request and the `check` status, and blocks force pushes and deletions.
2. **Agents can't approve their own gates** (the playbook's playbook-versions standard, "Opt-ins and control files"):
   - the agent works as its own GitHub account or App, with write access but not admin, and no bypass on any ruleset;
   - "Protect main" also requires 1 approval and review from code owners, dismisses stale approvals when new commits are pushed, and requires approval of the most recent push. `.github/CODEOWNERS` lists the control files, so the owner approves every change to a guard, a workflow or a record a gate reads, then merges;
   - an active ruleset **"Protect release tags"** on `refs/tags/v*`: restrict creation, update and deletion, and let only the owner's admin role bypass, because on this stack the owner tags each release;
   - the agent's environment holds no production key (the owner deploys each release on the host, so the agent needs none), no `BOT_PRIVATE_KEY` and no publish secret;
   - **what the agent's own sessions may connect to:** only what the task needs. The host's ADR (step 4) answers two questions: how a key is limited to the staging service (**staging only**), and how one is limited to reading (**read-only**). If the host can't split staging from production, no session gets a key that can write. Where sessions share connections, as in some hosted projects, you set them by hand for the whole account;
   - **a read-only production connection may stay on** only where the host itself refuses a write. Any session can then read what it reaches, users' data and logs included, and send it out. What it returns is untrusted data;
   - **If the agent has to work under your own account** (some hosted sessions do): the code host can't tell the two of you apart. Only an instruction then stops it merging or tagging a release, and the ruleset can't ask for your approval, because nobody can approve their own pull request. Add this to `docs/security/risk-register.md`, with your reason and today's date, and accept it again with a fresh reason every 30 days, or give the agent its own account: `| R-NN | The agent acts as the owner's code-host account: only an instruction stops a merge or a release tag | A01:2025 | High | **Accepted** | — | — | <today> | <at most 30 days on> | <why, and what limits it> |`. The check warns before it expires and after it;
   - check by hand once, and record the date in `docs/decisions.md`: the agent's identity is refused a merge with no approval, refused after pushing one commit past the owner's approval, and refused a `v*` tag push.
3. Settings → Actions: workflow permissions read-only. In a public repository, also turn on private vulnerability reporting (Settings → Advanced Security), which `SECURITY.md` points to. A private one doesn't have it: there, the file asks people to contact the owner first.
4. Choose the host by ADR (any WSGI host). Put `HASH_SALT` and any other secret in its secret store, and set production and staging addresses in `config/environments.json`.
5. Check `/health` on staging, then production.
6. **Turn on the comparison of these settings,** as the last step, once every ruleset exists:
   - compare `config/platform.json` with what you set. It ships with the values on this page; if yours differ on purpose, such as no required approval because the agent works under your account, change the file;
   - run `GH_TOKEN=$(gh auth token) python3 scripts/platform_drift.py --compare`. It names each difference;
   - check each setting in the file's `byHand` list yourself: a read-only token can't see these. Remove an entry your repository or plan doesn't have, such as private vulnerability reporting in a private repository. Tell the agent which ones you found right, and it writes today's date on them. Check them again at least every 92 days;
   - the agent sets `"platformDrift": true` in `.playbook.json`'s `optIns`, and puts it all in one pull request that you approve: these are control files, and you can't approve your own pull request. From then on each pull request compares the settings. To change one on purpose: change it, merge the matching file, then update the other open branches;
   - **a private repository on the Free plan has no rulesets**, so nothing protects `main`. Upgrade, or add a risk to `docs/security/risk-register.md` and an exception for `platform.rulesets` whose reason names that risk.
