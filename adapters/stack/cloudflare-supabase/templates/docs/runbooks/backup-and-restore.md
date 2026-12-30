# Backup and restore

How {{PROJECT}}'s production data is backed up, and how a restore is proved (the playbook's backup-and-restore standard).

- **RPO** (data we may lose): up to 24 hours with the nightly dump; minutes with the platform's point-in-time recovery.
- **RTO** (time to be back): 60 minutes. Edit both to what this project needs, and keep them true.

Last restore drill: none yet

Update that line after every drill (a real past date: a date in the future or one that isn't a date fails Health) (`Last restore drill: YYYY-MM-DD, restore took N minutes against the 60-minute RTO`). The Health workflow reads it (`scripts/ops-check.mjs`); with `optIns.productionData` a drill is due every 92 days.

## Which backup

- **A paid database plan:** its daily backups or point-in-time recovery are the backup. Note the plan here and restore from its dashboard.
- **The free plan:** the nightly Dump workflow (`.github/workflows/dump.yml`) is the backup, under an exception in `.playbook.json`:
  ```json
  { "id": "EX-BACKUP", "rule": "backup.nightly-dump", "owner": "<owner>", "reason": "Free plan, no paying users yet", "expires": "<at most a year out>" }
  ```

## Setting up the nightly dump (owner)

1. **A key pair kept offline.** On your own machine: `gpg --quick-generate-key "{{PROJECT}} backups" default default never`, then `gpg --armor --export "{{PROJECT}} backups"` into the repository variable `DUMP_PUBLIC_KEY`. Keep the private key and its passphrase off every server and out of the repository (a password manager and an offline copy).
2. **One private store.** A Cloudflare R2 bucket for dumps only, with a lifecycle rule deleting objects after the retention period (30 days by default; record it in the data inventory). An R2 API token with Object Read & Write on that bucket only.
3. **The `dump` environment** (Settings → Environments), deployment branches `main` only:
   - secrets: `DUMP_DB_URL` (the production database's connection string, session pooler, from the database dashboard), `DUMP_ACCESS_KEY_ID`, `DUMP_SECRET_ACCESS_KEY`;
   - variables: `DUMP_ENDPOINT` (`https://<account>.r2.cloudflarestorage.com`), `DUMP_BUCKET`, `PG_MAJOR` (the database's Postgres major version, 17 by default).
4. Run **Actions → Dump → Run workflow** and read the log: it ends by recording the time in `settings.last_dump_at`. Then the hourly Health run shows nothing past due, if `health()` returns that time as `lastDumpAt` ([an older project adds it](migrations.md#turning-on-the-schema-fingerprint)).

The dump records its time only after the store confirms an object of the file's size. A failed dump opens (or comments on) a `backup` issue, which stays open until you close it. Health opens a `health` issue when that time is more than 26 hours old, or when the exception is in force and no time is recorded.

## The restore drill (every 92 days at most)

On your own machine, with a stop time written down before you start (two hours):

1. Download the newest `dump-*.sql.gz.gpg` from the bucket.
2. Start a throwaway Postgres of the same major version (never staging or production), for example `docker run --rm -e POSTGRES_PASSWORD=x -p 5433:5432 postgres:17`.
3. `gpg --decrypt dump-….sql.gz.gpg | gunzip | psql postgres://postgres:x@localhost:5433/postgres` and time it. Errors about the platform's own roles and extensions are expected; errors on `public` objects aren't.
4. Prove it: `select public.playbook_schema()` on the copy shows the same `ledger` and `functions` sections as production's at that release (`node scripts/release-check.mjs` explains the sections), and a few known rows are there.
5. Record the date and the measured time in the line above, in a pull request. Over the RTO: raise it with the owner.

## Before a contract migration

Run the Dump workflow, wait for it to record its time, then run the pre-apply check with the dump time and the time you started:
`node scripts/release-check.mjs --pre-apply db/migrations/NNN_name.sql --db-version <N> --dump-at <settings.last_dump_at> --session-start <when you started>`.
It refuses a contract whose dump is older than the session.
