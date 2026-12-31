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
9. **Document every operation** with an example of its request, of each answer and of each error, and list it where the docs guard can check that every operation is named. An example is true: it fits its own schema. It uses made-up data, never a real person's.
10. **One contract for every interface.** Every interface the project has is described in one machine-readable document in the open interface-description standard (version 3.1): each operation the project serves, and each outside service it calls.
    - **Each operation says who may call it:**
      - *external* means anyone outside may call it: visitors, signed-in users, partners;
      - *internal* means only the system's own parts may: a scheduled job, another service, a workflow with a service credential;
      - an internal operation always requires a credential, and an external one says so when it's open.
    - **Each operation names its errors**, as well as its success.
    - **Each outside service it calls is listed** with its host, why the project calls it, and where that service's own documentation lives.
      A host the code builds at run time, which reading the code can't find, is declared by hand in the project's configuration.
    - **The document lives with the code and changes with it.** A local page renders it for people. That page listens on the developer's own machine only and answers only requests addressed to it, because it describes internal interfaces; it never lets the browser call production, and is never deployed.

## Enforced by

`guard:db-grants`, `guard:rate-limit`, `guard:docs`: where the API is a database's public functions, each is private unless listed as public, public ones call the per-caller guard first, and the architecture pages name every function. Rules 4–8 are review (the code and design reviews), and each project adds contract tests for its own operations. `guard:openapi` (from the project's `openApi` opt-in): rule 10, matching the interface document to what the code serves and calls, both ways, so an undocumented interface and a documented one that no longer exists both fail. `guard:contract-examples` (from `contractExamples`, which needs `openApi`): rule 9, a missing example or one that doesn't fit its schema fails, and so does a schema word the checker can't read.
