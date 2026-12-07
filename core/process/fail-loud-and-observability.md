# Fail loud, fail safe, and know when something's wrong

A silent failure costs more than a loud one, because nobody starts fixing it. Every failure, stall and skipped step reaches its owner quickly, with enough context to act. That's **fail loud**. What the system does when it breaks is **fail closed**: it refuses rather than guesses. Users see neither the noise nor the internals: they get a plain, safe message. That's **fail safe**.

## Fail closed (in code)

| Rule | Why |
|---|---|
| **Unreadable is not empty.** A file, row or response that can't be read is an error, never "nothing there". Never cache the empty answer | On a past project four bugs turned an unreadable file or a future timestamp into a confident wrong answer |
| **Missing config is not default-allow**, and a timeout is a failure, not a pass | Errors must never quietly loosen behaviour |
| **A check has three outcomes: passed, failed, did not run.** "Did not run" and "skipped" are never shown as passed | On a past project, sixteen tasks were sent back for "failing" checks while the CI minutes had simply run out |

## Fail loud (to the owner)

| Rule | Minimum |
|---|---|
| **No swallowed errors**: no empty `catch`, no bare `except: pass`, no ignored exit codes. Handle it, or re-raise with context | A lint rule where the stack has one (ESLint `no-empty`, ruff `BLE001` and `S110`) |
| **Every error says what failed, where, the input that caused it (minus secrets), and what to do next** | An error ID and a runbook link per alert |
| **An error you can't classify is a stop and an alert, not a retry.** Retry only known-transient errors, once or with a cap | A retry helper with an allowlist of retryable errors. On a past project an unrecognised spend-limit error was retried in a loop with no alert |
| **Detect stalls, not just crashes**: a heartbeat or "no progress in N minutes" check on every scheduled job, queue and pipeline. Every wait has a hard limit | The missed-night alert (`runbooks/untrusted-data-pipeline.md`); the hourly health check, whose every step has a limit below the job's and whose report says when a check timed out (`guard:health-fails-loud`); the backup's freshness (`runbooks/backup-and-restore.md`) |
| **Every pause names what it waits on and what clears it**, and the command it suggests exists | A paused state is a message, not a silence |
| **Failures go to one place with an owner** and stay open until acknowledged | The Health workflow opens one issue per problem and closes it on recovery |
| **Alert on the alerting.** A notification that fails to send is retried and recorded somewhere visible | A fallback channel or log |
| **Record what happened even when a run crashes**: partial logs, cost and outcome | Flush in `finally` or a shutdown hook. On a past project nineteen crashed runs were recorded as costing nothing |
| **One alert per fault**, with a count that survives a quiet period, escalating if it keeps coming back | Deduplicate by fault; never reset the count after one quiet cycle |

## Fail safe (to users)

- Users see a plain message and, where useful, an error ID. Stack traces, internal names and secrets stay in the logs.
- No secrets or personal data in logs or error text, ever. Log only allowlisted fields.

## Observe

| Practice | Minimum |
|---|---|
| **Structured logs** (one JSON object per line, with a request or correlation ID) from day one | A shared logger in the project |
| **A health check per service**, watched from outside | The `health()` function and the hourly Health workflow (`validation.md`) |
| **Three to five signals per service** (latency, errors, traffic, saturation), and a target (SLO) for the one users feel most | `docs/architecture/overview.md` names them |

## Respond

| Severity | Means | Respond within |
|---|---|---|
| **SEV1** | Users can't use the product, or data is exposed | 15 minutes |
| **SEV2** | Degraded: slow, a feature broken, a workaround exists | 1 hour |
| **SEV3** | Minor, cosmetic, or internal only | Next working day |

- The **production-incident** skill is the procedure: check production first, take the smallest undo, confirm recovery.
- **A blameless postmortem for every SEV1 and SEV2**, the same day, using `docs/templates/postmortem.md`. Every action has an owner, and every lesson gets a guard (`process/scaling-and-measurement.md`, "Lessons").
- Tune the response times in `AGENTS.md` `## This project` if they don't fit.
