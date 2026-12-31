# Tech stack

Every package, platform and runtime {{PROJECT}} depends on directly, and why (supply-chain rule 1; security baseline rule 28). Add a row in the pull request that adds one; remove it in the one that removes it. With `optIns.dependencyGuard`, a direct dependency without a row whose first cell is its name fails `guard:dependencies`. With `optIns.techStack`, an empty table, a missing cell or an unknown ring fails `guard:tech-stack`.

- **Ring:** Adopt (use it for new work), Trial (one place only, until its review), Hold (nothing new uses it).
- **Review by:** a date, or "none: <reason>". A date that has passed warns, and never blocks a change.
- **Exit cost:** what it takes to leave, in time and in what's lost.

The tools the workflows install from their own lockfiles (`tools/`) are the playbook's, and need no row here.

| Package | What it's for | Licence | Maintained by | Decided in | Ring | Review by | Exit cost |
|---|---|---|---|---|---|---|---|
| Python | Runs the service, its tests and the guards | PSF-2.0 | Python Software Foundation | The playbook's `python-service` stack, chosen when the project was made | Adopt | {{REVIEW_BY}} | High: the service is written in it |
| GitHub | Holds the code, the issues and the release record, and runs every check | Commercial service | GitHub, Inc. | The playbook's `python-service` stack, chosen when the project was made | Adopt | {{REVIEW_BY}} | Medium: the repository moves with git; the workflows and rulesets are rewritten |
| Semgrep | Scans every code change, in Check only, with the playbook's own rules | LGPL 2.1 or later | Semgrep, Inc. | The playbook's `python-service` stack, chosen when the project was made | Adopt | {{REVIEW_BY}} | Low: delete `tools/sast/` and three steps; the rules are in its format |
