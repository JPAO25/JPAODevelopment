# Supply chain and vulnerability management

Everything the project runs but didn't write is part of the product: packages, CI steps, browser tools, files from a CDN, the images CI runs on. Each is a way in.

## Rules

1. **Every dependency is a decision** (baseline rule 28): an ADR or a tech-stack entry with its licence and why it's needed. The fewest dependencies that do the job.
2. **Pin everything to an exact version, and third-party CI steps to a commit** (baseline rule 15). Files from a CDN carry an integrity hash (baseline rule 12).
3. **A software bill of materials (SBOM) is generated from the repository** in a standard format (CycloneDX JSON by default), committed, and checked on every change, so it's never out of date. It lists every package, CI step and browser tool the project uses, with its exact version.
4. **Updates arrive as their own pull requests**, proposed by a dependency bot, grouped, and merged only with the check passing. A security update is merged within the deadline for its severity.
5. **Vulnerabilities have deadlines by severity** (baseline rule 23): Critical and High within 1 day, Medium within 7 days, Low by the next Release. An open Critical or High blocks Release. Each one found goes in the risk register.
6. **Scan on every change and on a clock**: the dependencies and the SBOM against a public advisory database, and the repository and its history for secrets (baseline rule 35). A new advisory for something already in use is found by the clocked scan, not by luck.
7. **Know where each artifact came from.** What's deployed is built by CI from a known commit, and the release records that commit. Nothing reaches production from a developer's machine.
8. **A new supplier is assessed before first contact** (baseline rule 34).

## Enforced by

The stack adapter's SBOM guard regenerates the SBOM and fails if the committed one differs; the workflow guard fails on an unpinned CI step; the baseline guard fails on secrets and on CDN files without integrity hashes. The CI adapter's dependency bot proposes updates, and its scan runs against the SBOM.
