# Cloudflare + Supabase: the release steps

How the **release** skill is carried out on this stack, with the CI adapter for GitHub Actions. The skill's `SKILL.md` holds the stack-free procedure.

## Starting a Release

**Actions → Release → Run workflow:** branch `main`, confirm `release`, commit empty (the newest commit on `main`), bump **patch**, **minor** or **major**. The run's jobs are `pick`, `smoke` and `release` (`.github/workflows/release.yml`); the last one publishes the GitHub Release page.

Staging is `staging.<domain>`, behind Cloudflare Access. The smoke test passes Access with a service token kept in the GitHub `staging` environment.

## Rolling back

| Need | Do |
|---|---|
| **Fastest, the site only** | Cloudflare dashboard → Workers & Pages → the production Worker → Deployments → the previous one → **Rollback**. It lasts until the next deploy, including the nightly data publish |
| **A feature misbehaving** | `select set_setting('<feature>_on','false')` on the affected database |
| **Back to a release, for good** | **Release** with `commit` set to that release's commit on `main` (the release page's "Main" id). Production's ledger must fit it: a contract migration applied since then can't be rolled back past (a restore, `docs/runbooks/backup-and-restore.md`) |
| **Back to a release, past an open High** | As above, and tick **rollback**. It works only for a commit released before, records the open High in the run summary and the tag's notes, and still refuses an open Critical. Record the incident's finding in the risk register afterwards |

## The risk-register gate

Release's `pick` job reads `main`'s `docs/security/risk-register.md` and stops on a Critical or High that isn't *Fixed*, *Fixed (verified)*, or a High *Accepted* for at most 30 days and not expired, and on any row it can't read (`scripts/risk-gate.mjs`). Every pull request's check prints the same findings as warnings first (`tests/risk-register.test.mjs`). To release past a finding you can't fix today, accept it in the register (a High only, at most 30 days, with a reason and a compensating control) in a pull request.

## One-time setup

The `production` branch and its "Protect production" ruleset, then the production Worker's build branch switched from `main` to `production`: this adapter's `skills/new-project.md`, Day 2, and `runbooks/staging-environment.md`.

## A security patch that's too young

With `optIns.dependencyGuard`, the required check refuses a package version published less than 14 days ago (30 with an install script). When a fix for an open Critical or High can't wait:

1. Add an exception to `.playbook.json` for that version alone, expiring within 30 days: `{ "id": "EX-DEP-<n>", "rule": "dependency-age:<name>@<version>", "owner": "<owner>", "reason": "<the advisory it fixes>", "expires": "<date>" }`.
2. Put the patch and the exception in one pull request, with the advisory linked and the risk-register row it closes.
3. Remove the exception once the version is old enough (the check passes without it); `guard:dated` warns before it expires.
