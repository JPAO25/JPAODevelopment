# Coding and naming

Code is read far more often than it's written, by people and by agents with a small context. These rules keep it predictable, so a reader finds things where they expect them and changes one thing without breaking another.

## Code

- **One job per module.** Pure logic (dates, ids, parsing, rules) lives apart from what touches the outside world (the page, the network, the database), so it can be tested without stand-ins.
- **Small functions with plain names**, each doing what its name says. A function that needs "and" in its name is two functions.
- **No dead code.** Delete it; version control remembers. A feature turned off for now is a release toggle with an owner and a date (`configuration.md`, rule 8), not a commented-out block.
- **Fail closed** (`process/fail-loud-and-observability.md`): an unexpected value stops with a clear error rather than guessing.
- **Comments say why, not what.** The why that matters later is the incident, the rule or the decision behind a line; link it.
- **No clever code.** Prefer the obvious version unless a measurement shows the clever one is needed, and then say so in a comment.
- **Format with the stack's formatter, or with none.** Never hand-format against it; formatting is never a review topic.

## Names

| Thing | Convention | Example |
|---|---|---|
| Files and folders | lowercase words joined by hyphens, with their extension | `validate-data.mjs`, `risk-register.md` |
| Database migrations | a three-digit number, an underscore, then words joined by underscores | `012_event_counts.sql` |
| Branches | `kind/topic`, with the requirement or ADR ID in front when there is one (`communication.md`) | `feat/REQ-012-date-search` |
| Records with an ID | a prefix and a number from one source, never reused | `REQ-012`, `ADR-0007`, `R-14`, `EX-001` |
| Functions and variables | the stack's convention, consistent within the project | |
| Names in general | the domain's words, the same word for the same thing everywhere | "event", never "event" in one file and "item" in the next |

Abbreviations only when the domain uses them. A name that needs a comment to explain it is the wrong name.

## Enforced by

`guard:names`: file and migration names in the folders a project lists. The rest is review: the code review reads every changed line, and the design review checks module boundaries. `guard:layers`, from `optIns.layers`: each code file belongs to one part declared in `config/architecture.json`, and an import or a name that part may not use fails. Until the key is set, boundaries are review.
