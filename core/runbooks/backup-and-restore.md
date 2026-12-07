# Runbook: backup and restore

A backup nobody has restored is a hope. This standard says how much data a project may lose, how fast it must be back, how the backup is taken when the platform doesn't take one, and how a restore is proved. On a past project, the only backup turned out to be the platform's free tier, which kept none: nobody knew until a restore was needed.

## Rules

1. **Every project with production data states its RPO and RTO** in its runbook: how much data it may lose (the recovery point objective) and how long a restore may take (the recovery time objective). Say what the plan actually gives, not what it should: a free database plan with a nightly dump has an RPO of up to 24 hours.
2. **The platform's backups come first.** A plan with point-in-time recovery or daily backups is the backup; the runbook names it and how to restore from it.
3. **Without them, a nightly dump is an exception**, recorded with an owner, a reason and an expiry like any other (`process/playbook-versions.md`), and replaced by a plan with backups once there are paying users. The dump:
   - holds the schema, the data and the roles (without passwords);
   - is encrypted on the machine that takes it, to a key whose private half is kept offline by the owner, so nothing readable leaves it;
   - goes to **one** named private store, with a retention period (baseline rule 30), reached by its own credential that can do nothing else;
   - has its time recorded only **after** the upload is confirmed (the object exists and has the file's size), in one place the monitor reads.
4. **The monitor fails loud.** It opens an issue when the recorded dump is more than 26 hours old, or when the exception is in force and no dump time is recorded at all. Every wait in it has a time limit, and a check that timed out says so in the issue.
5. **A restore drill proves the backup at least every 92 days**: decrypt with the offline key, restore into a throwaway database (never staging or production), pass the schema fingerprint and ledger check against the release it came from, record the measured restore time against the RTO, and stop at a stated time limit. The drill's date is recorded where the dated guards read it.
6. **Before a contract migration under the exception**, take a fresh dump and confirm it, and apply the migration only when the recorded dump is newer than the start of the apply session: undoing a contract takes a restore (`engineering/data-evolution.md`).
7. **Dated guards warn first.** A drill coming due warns in the check from 14 days ahead; past due, it fails in the scheduled health check and at release, but never blocks staging or a rollback to a commit released before (`process/playbook-versions.md`).

## Enforced by

`guard:dump-freshness` and `guard:health-fails-loud`: rule 4. `guard:drill-date` and `guard:dated`: rules 5 and 7. `guard:workflows`: rule 3's encryption, confirmation before recording, and one record place. `guard:exceptions`: rule 3's expiry. Rules 1, 2 and 6: review (the **apply-migration** skill's pre-apply step checks rule 6 when it's run).
