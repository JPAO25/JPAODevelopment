# Logging

Logs exist to answer one question fast: what happened, to which request, and why. They're also where secrets and personal data leak most often.

## Rules

1. **Structured, one event per line**: a timestamp in UTC, a level, an event name, and fields, as machine-readable text (one JSON object per line by default). Never free text a parser has to guess at.
2. **Levels mean something**: `error` needs someone to act; `warn` is unusual but handled; `info` is a normal event worth keeping; `debug` is off in production.
3. **Every request and job run carries a correlation ID**, passed to everything it calls and written on every line, so one failure can be traced end to end.
4. **Never log secrets, tokens, keys, passwords, full personal data, or request bodies.** Log a hash or the last four characters when an identifier is needed. A visitor's address is stored only as a salted hash (baseline rule 3).
5. **Shipped client code doesn't write to the browser console.** Errors a visitor's page meets go to the project's error signal, with no personal data, or nowhere.
6. **Log the outcome, not only the attempt**: what was decided, how many rows changed, how long it took. A job's last line says whether it succeeded and what it produced (an empty result is a failure, not a success).
7. **Keep logs only as long as they're useful**, like any data (baseline rule 30), and never copy production logs into staging or development.
8. **Alerts come from signals, not from reading logs.** A condition that needs a person is a health check or a counted signal (`process/fail-loud-and-observability.md`), with the log as the detail behind it.

## Enforced by

The stack adapter's engineering guard fails if shipped client code calls the console, and the baseline guard fails on secrets in the repository. Rules 1–3 and 6 are checked in review, and in the diff-only review's search for secrets or personal data in logs. A stack with a server adds a guard that its logger writes structured lines and redacts named fields.
