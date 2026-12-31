# Runbook: release and roll back

Merged PRs go to **staging**. They reach visitors only when the owner presses **Release**. (Scheduled data goes to both through its gate, without a Release.)

## Release (the owner)

1. **Check staging**: open `staging.<domain>` (behind Access) and look at what changed.
2. **Database and function changes first:** tell the agent "I'm releasing". It replies with the migrations and functions production still needs. Say yes to that list and switch production access on; it applies only those ([applying a migration](migrations.md)). Switch access off after step 5, or as soon as the release is put off, and have that checked and recorded. Release refuses while the two databases differ, and lists what differs.
3. **Actions → Release → Run workflow:** branch `main`, confirm `release`, commit empty (the newest commit on `main`), bump **patch**, **minor** or **major** (the Unreleased lines in `CHANGELOG.md` show what's going out).
4. **The run:**
   - `pick`: the guards (owner, `main`, the word typed), the commit, an earlier staging smoke pass, and `main`'s risk register (no open Critical or High);
   - `smoke`: if there was no pass, wait until staging serves this exact build, then the browser test;
   - `release`: the DB fingerprints match, production's migration ledger fits the commit, no dated check is overdue, and then `production`'s tree is made exactly the commit's tree in a merge commit, pushed by the bot;
   - the hosting platform deploys in 1–3 minutes;
   - the production smoke test runs on the push;
   - tag `vX.Y.Z`, the GitHub Release page, and the changelog stamped on `main`.
5. **Check the live site** in a private window ([live-site check](live-site-check.md)).

Only the owner can run it. It refuses anyone else, any branch but `main`, and a missing confirm word. On a plan with no required reviewers for private repos, **these guards are the approval** (record it as an accepted risk).

## Roll back

| Need | Do |
|---|---|
| **Fastest, the site only** | Hosting dashboard → the production Worker → Deployments → the previous one → **Rollback**. It lasts until the next deploy (including the nightly data publish). Not past a contract migration: the old code needs what it removed |
| **Properly** | Run **Release** with `commit` set to the last good commit on `main` (normally the previous release). Release won't smoke-test an older commit, because staging runs only `main`'s newest, so use one that was released before |
| **A feature misbehaving** | Its **kill switch** in settings (`select set_setting('<feature>_on','false')`), on the affected environment. It needs no deploy and survives redeploys. Don't use the platform rollback for this, because the nightly publish brings the feature back |
| **A database change** | A new migration that undoes it, staging first |

## If something fails

| Message | Do |
|---|---|
| Staging smoke failed | Read the smoke job's log in the Release run, fix it in a PR, and release again |
| Staging "shows an Access sign-in page" | Check the service token in the `staging` environment, its expiry, and its Service Auth policy. The test stops at once instead of waiting |
| "hasn't passed the staging smoke test, and staging no longer runs it" | Release `main`'s newest commit, or one released before |
| "The databases differ" | Once the owner says yes to it, apply the missing production migration, then release again |
| "Blocks Release" with a risk-register row | Fix it, or accept a High for at most 30 days with a reason, in a pull request. A rollback to a commit released before can pass an open High with the **rollback** input; a Critical never passes |
| "production is behind" (the ledger) | Once the owner says yes to it, apply the migration it names to production, then release again |
| A dated check is past due (a restore drill, say) | Do it and record it, then release again. A rollback to a commit released before only warns |
| Staging is "still serving" another build | Look at the staging deploy in the hosting dashboard; when it has finished, release again |
| Tagging failed after the push | Production is out. Tag the Release's own merge commit, not a data push that came after it, before anything else is released. If the tag ruleset lets only the bot, the owner adds themselves to its bypass list, tags, and removes themselves: `git tag -a vX.Y.Z "$(git log -1 --merges --first-parent --format=%H origin/production)" -m "…"`, push it, and create the Release page from the changelog |
| The production smoke test failed | Look at the live site first. Roll back if visitors are affected |

## One-time setup (summary; the project playbook's staging runbook has the detail)

The `production` branch is created from `main`, with a "Protect production" ruleset: restrict creation, update and deletion, block force pushes, and let the bot bypass. The hosting platform's production build branch is switched from `main` to `production` on a quiet morning, then run one Release and check the live site.
