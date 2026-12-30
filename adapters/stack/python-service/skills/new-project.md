# Python service: the new-project steps

How the **new-project** skill is carried out for a Python service. The skill's `SKILL.md` holds the stack-free steps.

## Day 0: the repo

```sh
./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> \
  [--profile lightweight|standard|advanced] [--description "One line."]
```

It scaffolds, writes the SBOM, runs `bash scripts/check.sh` (every check passes on a fresh scaffold), and lists the placeholders left to fill. An existing repository is brought in with `node scaffold.mjs <repo> --adopt …`.

Then write the first endpoint's contract in `docs/architecture/overview.md`, the charter and REQ-001, and commit.

## Day 1: GitHub and the host (owner)

1. Create the repository and push `main`; the "Protect main" ruleset requires a pull request and the `check` status.
2. **Agents can't approve their own gates** (the playbook's playbook-versions standard, "Opt-ins and control files"):
   - the agent works as its own GitHub account or App, with write access but not admin, and no bypass on any ruleset;
   - "Protect main" also requires review from code owners, dismisses stale approvals when new commits are pushed, and requires approval of the most recent push. `.github/CODEOWNERS` lists the control files, so the owner approves every change to a guard, a workflow or a record a gate reads, then merges;
   - a ruleset **"Protect release tags"** on `refs/tags/v*`: restrict creation, update and deletion, and let only the owner's admin role bypass, because on this stack the owner tags each release;
   - the agent's environment holds no production key (the owner deploys each release on the host, so the agent needs none), no `BOT_PRIVATE_KEY` and no publish secret;
   - check by hand once, and record the date in `docs/decisions.md`: the agent's identity is refused a merge with no approval, refused after pushing one commit past the owner's approval, and refused a `v*` tag push.
3. Settings → Actions: workflow permissions read-only. In a public repository, also turn on private vulnerability reporting (Settings → Advanced Security), which `SECURITY.md` points to. A private one doesn\'t have it: there, the file asks people to contact the owner first.
4. Choose the host by ADR (any WSGI host). Put `HASH_SALT` and any other secret in its secret store, and set production and staging addresses in `config/environments.json`.
5. Check `/health` on staging, then production.
