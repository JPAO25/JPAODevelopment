# Supplier assessment: Semgrep Community Edition

For ADR-0004 rule 9 and its decision D2 (a): the analyzer that scans every code change. Baseline rule 34 asks for this page and the owner's approval before it's built in.

**Decision:** approved by the owner on 2026-12-30, for this use only. Review by 2027-06-30.

| Question | Answer |
|---|---|
| Who runs it | Semgrep, Inc. The source is public (`github.com/semgrep/semgrep`), with a release about every week |
| What it is | A program that searches code for patterns. It reads files and prints a report. It doesn't run the project's code |
| Licence | The engine: LGPL 2.1 or later. We run it and don't ship it, so it asks nothing of a project's own code. The vendor's own rules have a separate, stricter licence; **we use none of them** and write our own |
| Cost | Free. No account and no key |
| What a scan sends | Nothing, with metrics and the version check both off. **Measured:** with both off, a scan opened no network connection. With metrics on, it tried `metrics.semgrep.dev` and `semgrep.dev`. The build adds a test that scans with the network blocked |
| What an install sends | The names and versions of its packages, to the public Python package index |
| What it could do with our data | It can read the code in the job that runs it. That job holds no secret and no saved token |
| What comes in | **67 packages, 346 MB.** Each is pinned to an exact version with a hash, prebuilt, and at least 14 days old. The version is 1.189.0, from 2026-12-09. The newest, 1.190.0, is 13 days old |
| The packages' licences | MIT, BSD, Apache 2.0, PSF, MPL 2.0 (`certifi`), and LGPL (Semgrep itself). `face` and `peewee` name none in the index; their packages carry a BSD and an MIT text |
| Time | 12 seconds to install, about 3 to scan a small project |
| Leaving it | Low: delete `tools/sast/` and three workflow steps, and set the key aside with an exception. The rules are ours, but in its format |

## Known vulnerabilities

Two of the 67 packages have published advisories, and Semgrep's own version limits stop us taking the fixed versions:

| Package | Advisories | Does it matter here? |
|---|---|---|
| `mcp` 1.29.0 (fixed in 1.30.0; Semgrep, its newest version included, requires exactly 1.29.0) | 5 | All are about running or calling a server of that kind. A scan starts none and calls none |
| `wcmatch` 8.5.2 (fixed in 13.0.0; Semgrep requires 8.x) | 2 | A crafted file name could make matching slow. Someone who can already open a pull request could make the step run out of time. It would then fail, not pass |

**What this means in practice:** the code host's dependency alerts will list these seven in every project that turns the scan on, until Semgrep raises its limits. Each project can't fix them itself. The playbook records them once, with the reasons above and a review date, and the seeded risk register carries the same row.

## What would change the answer

- An advisory that a scan can reach.
- A release that needs an account, or contacts the vendor with both switches off.
- A licence change to the engine.

## Recommendation

Approve it for this one use: in the required check, with our own rules, no secret in the job, and the exact versions pinned. Review the approval on 2027-06-30.
