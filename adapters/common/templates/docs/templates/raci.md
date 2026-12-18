# RACI

Who is Responsible, Accountable, Consulted and Informed for each recurring activity. Exactly one **A** per row. Review it when the team changes.

| Activity | Owner | Planner | Builder | Reviewer | Security | CI / bot |
|---|---|---|---|---|---|---|
| Accept a requirement | A | R | C | C | C | |
| Write and accept an ADR | A | R | C | C | C | |
| Build a task | I | C | R | | | |
| Diff-only review of a PR | I | | | R | C | |
| Merge a PR | A | I | I | C | | |
| Apply a migration to staging | I | | R | | | |
| Release to production | A, R | I | I | | | R (bot push) |
| Security review before a busy season | A | | | C | R | |
| Close out a decision | A | R | C | C | | |
