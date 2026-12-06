# API design

An API is a promise to everyone who calls it, including the project's own page, scheduled jobs and other agents. Breaking it silently breaks them silently.

## Rules

1. **Design the contract first.** Name each operation, its inputs with their types and limits, its outputs, and every error it can return, before writing the code. Write it where callers can read it: the architecture page or an interface file.
2. **Private by default.** An operation is reachable only by the callers it names (security baseline rules 1–2). A public one limits each caller and answers "too many requests" over its limit.
3. **Validate every input at the edge**: type, length, range and format, against an allowlist. Normalise first (baseline rule 25). Reject what doesn't fit with a clear error rather than coercing it.
4. **Errors are part of the contract.** Each has a stable code, a plain message safe to show, and no internal detail (no stack traces, queries or file paths). The same failure always returns the same code.
5. **Safe to retry.** A write that a client may repeat (a timeout, a double click) carries an idempotency key or is naturally idempotent, so a retry never doubles its effect.
6. **Bounded responses.** Lists are paged with a maximum page size. No operation returns an unbounded amount of data or does unbounded work for one call.
7. **Version by addition.** Add fields and operations; don't change the meaning or type of an existing one. A change a caller must adapt to is a new version alongside the old, with a date the old one ends, announced in the changelog.
8. **Times are UTC with an offset, money is integer minor units with a currency, IDs are opaque strings.** A caller never parses meaning out of an ID.
9. **Document every operation** with an example request and response, and list it where the docs guard can check that every operation is named.

## Enforced by

On the default stack the API is the database's public functions: the baseline guard checks that each is private unless listed as public, that public ones call the per-caller guard first, and the docs guard checks that the architecture pages name every function. Rules 4–8 are checked in the diff-only and design reviews, and each project adds contract tests for its own operations. A stack that serves an HTTP API adds a guard that the API description and the routes match.
