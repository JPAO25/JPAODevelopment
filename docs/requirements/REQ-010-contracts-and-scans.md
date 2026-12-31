# REQ-010: A project's documented contracts are true, and its code is scanned on every change

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v4.0.0 ([ADR-0004](../adr/0004-checkable-architecture.md), §15)
**From:** [ADR-0004](../adr/0004-checkable-architecture.md), rules 7 to 10
**Depends on:** REQ-009 AC-1 and SEC-1 (how a guard arrives and is protected); the owner's answers to D2 and D3

## Why

Someone who calls a project's interface should be able to trust its examples. Someone who runs a project should know that every code change was scanned, and how to report a hole. These criteria assume D2 (a) and D3 (a).

## Acceptance criteria

One practice per criterion. Each new guard has a known-bad and a known-good fixture, and is broken once on purpose. Names of new test files are proposals; the guard IDs are fixed.

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | **Every operation has its examples** (rule 7). With `contractExamples` on, an operation missing an example of a request body, a success or an error that its document describes fails and is named. A `204` needs none. A parameter's example isn't required. agent-bot registers no such guard, with the reason. The guidance says an example holds no real personal data | `guard:contract-examples` (`tests/contract-examples.test.mjs`, `tests/test_contract_examples.py`): a fixture per case; `review` of the guidance | #PRNUM: `contract-examples` tests, the review; agent-bot's reason is in its `adapter.json` |
| AC-2 | **Every example matches its own schema** (rule 7). A wrong type, a missing required field or an unknown value fails and names the operation, a parameter's example included. A schema word the checker doesn't know fails and is named; it's never skipped | `guard:contract-examples`: a fixture per schema word it knows, and one it doesn't | #PRNUM: `contract-examples` tests: `tests/contract-cases.json` has a case per schema word |
| AC-3 | **Events and webhooks have one written contract** (rule 8). The new standard states delivery, event IDs and versions, the signature, and how secrets rotate. It's listed in `index.json`, names no tool, and is loaded by **code-review** and **security-assessment**. A line of **independent-review**'s Security row is reworded to point to it, with no line added | `guard:tool-free`; `guard:contracts`; `guard:budgets`; `review` by the security reviewer | #PRNUM: `guard:tool-free`, `guard:contracts`, `guard:budgets`, the review |
| AC-4 | **The analyzer catches what its rules describe** (rule 9). For each of the playbook's rules, a bad sample fails and a good one passes, in every language the rule covers. `core/validation.md` names the steps that run only in CI, by replacing words, and the local check says the scan didn't run | A step of `scripts/selftest.sh`; `guard:static-analysis` for the local message | #PRNUM: `guard:sast-rules` (step 5f of `scripts/selftest.sh`, and the `sast` job): 19 rules, 61 bad lines found and no good one |
| AC-5 | **A registry outage is survivable** (rule 9; ADR-0004, section 6). The install uses a cache keyed to the lockfile, whose packages are still checked against their hashes, and retries once. If it still can't install, the step fails and says so. The CI page gives the steps for an outage, and says that a re-run is right after "couldn't install" or "couldn't read", unlike after a failed test | `guard:workflows`: the cache key and the limits; a stub registry that fails once, then always; `review` of the CI page | #PRNUM: `static-analysis` tests (a stub index that fails once, then always), `workflows` tests, the review |
| AC-6 | **The security practices are mapped** (rule 10). `core/security/ssdf-map.md` lists every practice of the framework's version 1.1 with the playbook rule that carries it out, or "not covered". **security-assessment** loads it within its budget | `guard:budgets`; `review`: the count of practices against the published list | #PRNUM: `guard:budgets`, the review: 19 practices |
| AC-7 | **Every new project says how to report a hole** (rule 10). A new scaffold has a `SECURITY.md` filled in from its own values, with a private way to report, what to expect, and no placeholder left | `guard:scaffold`, on every stack | #PRNUM: `guard:scaffold`, three stacks |
| AC-8 | **The deployed site keeps its security headers** (rule 10). On cloudflare-supabase, the smoke test fails when any header of baseline rule 12b is missing, and names it. The changelog gives existing projects the lines to add, as an option | The smoke script's test: a good response, and one missing each header; `review` of the changelog | #PRNUM: `guard:smoke-headers` (the smoke script against a stand-in browser), the `site-headers` test, the review |

## Security acceptance criteria

| ID | Who may and may not | Input accepted and refused | Limits per caller | Data stored, how long, who reads it | Sent outside, to whom | When it fails | Proof | Evidence |
|---|---|---|---|---|---|---|---|---|
| SEC-1 | (Rule 8) The standard says: only a sender with the endpoint's own secret is believed | A receiver refuses a wrong signature, an altered or oversized body, a timestamp more than five minutes old or in the future, a replayed ID and a revoked secret | The body's size is capped before it's read | Secrets of 24 to 64 random bytes. A handled ID is kept for at least twice the time tolerance and the sender's whole retry period | A sender checks the address it actually connects to, refuses an internal one, and follows no unchecked redirect | Refused before parsing. A retry is signed afresh. A leaked secret stops at once | `review` by the security reviewer: each case is in the standard's list of hostile cases | #PRNUM: The review |
| SEC-2 | (Rule 9) Only pinned, hashed, prebuilt packages from one index enter the job. The supplier assessment is approved before the build | In `tools/sast/requirements.txt`, each of these fails and is named: an entry with no hash, a range, a second or foreign index, a URL, a pin under 14 days old, a publish time that can't be read | None: no caller | Every package is in the SBOM | The package index, for names and versions only | The analyzer isn't installed, and the job fails. An install from `tools/sast/` without both `--require-hashes` and `--only-binary :all:` fails; other installs keep today's rule | `guard:dependencies`, `guard:dependency-age` (a stubbed index), `guard:sbom` and `guard:workflows`: a fixture per case, on all three stacks; `review` of the assessment | #PRNUM: `static-analysis` tests; [the supplier assessment](../research/2026-12-30-semgrep-supplier-assessment.md), approved by the owner on 2026-12-30 |
| SEC-3 | (Rule 9) A suppression counts only with a reason on its line, and every new one is named in the summary | Each of these fails: code after a syntax error, any entry in the report's `errors` whatever its level or the exit code, a file in an ignored folder or over the size limit, an ignore file, a suppression with no reason, an empty scan, a tracked source file missing from the `scanned` list. The list of source files is the one `guard:layers` uses | None: no caller | None | Nothing: metrics and version check are off, for `--version` too, and no rule is fetched | "Not read" fails, and names the file | `guard:static-analysis`: a hostile fixture per case; a scan behind a proxy that fails it on any connection | #PRNUM: `static-analysis` tests; `guard:sast-rules`: hostile files in a new project, and a proxy that counts connections |
| SEC-4 | (Rule 9) The analyzer's step gets no secret, and the checkout saves no token. The project's own code can't run before it | A test that rewrites `tools/sast/rules.yml` when loaded doesn't hide its own finding | Its own time limit. Together, the steps' limits fit the job's, with room for the tests | Its own virtual environment, gone with the runner | See SEC-2 and SEC-3 | A synced Check fails its guard if the step is missing, comes after the project's check, can be skipped except on a docs-only change or a draft, or runs when the dependency guards failed. If it fails, the project's check still runs | `guard:workflows`: a workflow fixture per case, on every stack; the rewriting test, run in the real order | #PRNUM: `static-analysis` and `workflows` tests; `guard:sast-rules`: a settings file and a test that rewrite the rules, in `ci.yml`'s order |

## Out of scope

Sending examples to the running app, a scan of the running site (D3), code that sends or receives webhooks, SQL, and scripts inside HTML.

## Ready to start (Definition of Ready)

- [x] Every criterion has its proof named
- [x] One owner
- [x] Split: the owner asked for all of ADR-0004 in v4.0.0, one pull request for each of its three parts. This is the second
- [x] Dependencies: ADR-0004 accepted; REQ-009 AC-1 and SEC-1 (#79); the analyzer's supplier assessment, approved
- [x] An ADR
- [x] Security acceptance criteria filled in

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0004](../adr/0004-checkable-architecture.md), rules 7 to 10 |
| Pull requests | #PRNUM |
| Tests | In each stack: `contract-examples` (not agent-bot), `static-analysis`, `workflows`, `opt-in`, `control-files`; cloudflare-supabase: `site-headers`. `guard:sast-rules`, `guard:scaffold` and `guard:upgrade` in `scripts/selftest.sh`. [The reviews](../research/2026-12-31-adr-0004-part-2-review.md) |
| Depends on | REQ-009 |
