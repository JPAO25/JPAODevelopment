# Supply chain and vulnerability management

Everything the project runs but didn't write is part of the product: packages, CI steps, browser tools, files from a CDN, the images CI runs on. Each is a way in.

## Rules

1. **Every dependency is a decision** (baseline rule 28): an ADR or a tech-stack entry with its licence and why it's needed. The fewest dependencies that do the job. Platforms and runtimes get an entry too. Each entry also says its **ring** (Adopt: use it for new work; Trial: one place only, until its review; Hold: nothing new uses it), a **review-by date**, and its **exit cost**: what leaving takes, in time and in what's lost.
2. **Pin everything to an exact version, and third-party CI steps to a commit** (baseline rule 15). Packages come only from the one public registry for their language, through a lockfile that records an integrity hash for every package, direct or not; CI installs only from that lockfile, with install scripts off. Files from a CDN carry an integrity hash (baseline rule 12).
3. **A software bill of materials (SBOM) is generated from the repository** in a standard format (CycloneDX JSON by default), committed, and checked on every change, so it's never out of date. It lists every package, CI step and browser tool the project uses, with its exact version.
4. **Updates arrive as their own pull requests**, proposed by a dependency bot, grouped, and merged only with the check passing. A security update is merged within the deadline for its severity.
5. **Vulnerabilities have deadlines by severity** (baseline rule 23): Critical and High within 1 day, Medium within 7 days, Low by the next Release. An open Critical or High blocks Release. Each one found goes in the risk register.
6. **Scan on every change and on a clock**: the dependencies and the SBOM against a public advisory database, and the repository and its history for secrets (baseline rule 35). A new advisory for something already in use is found by the clocked scan, not by luck.
7. **Know where each artifact came from.** What's deployed is built by CI from a known commit, and the release records that commit. Nothing reaches production from a developer's machine.
8. **A new supplier is assessed before first contact** (baseline rule 34).
9. **A package version must be old enough before it's used**: at least 14 days since it was published, 30 for one that runs code when installed. Most malicious releases are found and pulled within days. The age is read from the public registry itself, whatever the project's own registry settings say, and a check that can't reach it fails. A security fix that can't wait goes in under a per-package exception with an expiry, and the dependency bot waits the same 14 days before proposing an update.

## Enforced by

`guard:sbom`, `guard:workflows`, `guard:secrets`: the SBOM is regenerated and fails if the committed one differs, recording a range as a range; an unpinned CI step, or an install that skips the lockfile or runs install scripts, fails; no secret is in the repository. `guard:dependencies`: rules 1 and 2 (exact versions, a complete hashed lockfile from the one registry, a tech-stack row per direct dependency). `guard:dependency-age`: rule 9, in the required check. With `optIns.staticAnalysis`, both read the code scan's lockfile too. All of these wait for the project to opt in, except the workflow and SBOM checks. Integrity hashes on CDN files are review. The CI adapter's dependency bot proposes updates, and its scan runs against the SBOM. `guard:tech-stack`, from `optIns.techStack`: an empty table, a missing cell or an unknown ring fails, and a review date that has passed only warns.
