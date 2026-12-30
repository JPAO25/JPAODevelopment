# Runbook: release and roll back

**When:** shipping `main` to production. **Why:** production changes only through a known, checked commit.

| Step | Where | Go-ahead |
|---|---|---|
| 1. Move the Unreleased changelog lines under `vX.Y.Z`, in a pull request | The repository | The owner says he's releasing, and merges |
| 2. Check passes on that commit, and staging answers `/health` on it | CI, staging | The merge |
| 3. Tag that commit `vX.Y.Z` | The repository | The owner does it: only their role can create a release tag |
| 4. Deploy the tag to production | The host | The owner |

## Checks after

`/health` answers `{"ok": true}` on production, and one real request works.

**Worked if:** the version the host reports is the tag, and the error rate in the logs is no higher than before.

## If something fails

| Message | Do |
|---|---|
| `/health` fails after the deploy | Deploy the previous tag, then find the cause on staging |
