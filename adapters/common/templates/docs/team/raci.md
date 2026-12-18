# {{PROJECT}}: RACI

Copied from `docs/templates/raci.md` when the project was scaffolded on the Advanced profile. Edit the roles to match the team; keep exactly one **A** per row.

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
