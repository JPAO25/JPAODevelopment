# Quality attributes: which quality wins, and by how much

A product can't be the most secure, the cheapest and the fastest at once. Ranking them once, in the charter, settles the arguments that otherwise come back with every design.

## Rules

| Rule | Minimum |
|---|---|
| **The charter ranks three to five attributes**, most important first: for example security, then cost, then speed. Others: availability, privacy, accessibility, ease of change | `docs/charter.md`, "What matters most". The owner decides the order |
| **When two conflict, the higher one wins.** Going against the order is the owner's decision, in an ADR | A design that serves a lower attribute at a higher one's cost is a review finding |
| **Each ranked attribute has at least one scenario with a number.** An attribute nobody can measure can't win or lose | A row `QAS-nn` in a requirement's criteria table, beside its `AC-nn` rows |
| **A scenario is proved like any other criterion**: a test, a budget the check enforces, or a check by hand | Its Proof column; **validate-acceptance** reads it |

## Writing a scenario

Three parts: **the trigger, the response, and a number**. Say where the number comes from: a user's need, a law, a measurement or a limit on spending. A number with no source is a question for the owner.

| Attribute | Too vague | A scenario |
|---|---|---|
| Speed | "Search is fast" | 100 people search at once: 95 in 100 see results within 1 second |
| Availability | "The site is reliable" | The data store is down: visitors still read every page, and the owner is told within 1 hour |
| Cost | "Cheap to run" | Visits rise tenfold in a day: the month's bill stays under the charter's limit |
| Security | "Sign-in is secure" | One address tries 20 wrong passwords in a minute: every try after the fifth is refused |
| Ease of change | "Modular" | A new data source is added: only one part's files change |

Don't write one for every attribute on every requirement. Write one where the requirement would be judged a failure if the number were missed.

**Enforced by** `guard:adr-trace`: an ADR that names a `QAS-nn` its requirement doesn't have fails, as with any criterion. The ranking and the numbers are review.
