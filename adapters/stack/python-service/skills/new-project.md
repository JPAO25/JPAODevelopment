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
2. Settings → Actions: workflow permissions read-only.
3. Choose the host by ADR (any WSGI host). Put `HASH_SALT` and any other secret in its secret store, and set production and staging addresses in `config/environments.json`.
4. Check `/health` on staging, then production.
