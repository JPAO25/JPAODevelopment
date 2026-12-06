# Runbook: release and roll back

**When:** shipping `main` to production. **Why:** production changes only through a known, checked commit.

| Step | Where | Go-ahead |
|---|---|---|
| 1. Check passes on the commit, and staging answers `/health` on it | CI, staging | The merge |
| 2. Tag `vX.Y.Z`, move the Unreleased changelog lines under it | The repository | The owner says he's releasing |
| 3. Deploy the tag to production | The host | The owner |

## Checks after

`/health` answers `{"ok": true}` on production, and one real request works.

**Worked if:** the version the host reports is the tag, and the error rate in the logs is no higher than before.

## If something fails

| Message | Do |
|---|---|
| `/health` fails after the deploy | Deploy the previous tag, then find the cause on staging |
