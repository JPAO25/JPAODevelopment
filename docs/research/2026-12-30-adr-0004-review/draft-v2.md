# ADR-0004: Make the architecture checkable, compare platform settings with what's declared, and compute the measures

**Status:** Proposed
**Date:** 2026-12-30
**Deciders:** the owner. Written with Claude.
**Builds on:** [ADR-0001](../../adr/0001-sdlc-practices-from-five-role-review.md), rules 1, 3, 11, 12, 14 and 15, and its 2026-12-30 amendment (the architecture reviewer ships early)
**Amends:** ADR-0001 rule 12, if D5 (a) is accepted: the review dates of ADRs and technologies warn and never block. ADR-0001 gets a dated row that day
**Serves:** the Definition of Success (`docs/definition-of-success.md`), items 1, 6 and 9; REQ-004, REQ-009, REQ-010 and REQ-011
**Amended by:** (none yet; dated rows in §15)
**Tracked in:** the pull request that adds this file

## 1. Context

ADR-0001 left Release D, eleven practices, to this ADR ([REQ-004](../../requirements/REQ-004-release-d-architecture.md)). What's true on `main` today:

- **The layer rule is a sentence, not a check.** `core/validation.md` lists "Layers" as enforced by `review`, until an architecture ADR names a test. No stack ships one. The code already has layers: `src/guard.mjs` under `src/bot.mjs`, and `logic.py` under `app.py`. In cloudflare-supabase, `src/core.js` is meant to be free of the page, but `scripts/build.mjs` joins it to `src/app.js` as text, so there's no import to check.
- **The overview page can go stale unseen.** `guard:docs` checks that a path named in it exists. Nothing checks that every part of the code is named.
- **ADRs never come back.** The template has no review date, and no status for a decision that was rejected or is no longer advised.
- **Platform settings live only on the platform.** The rulesets "Protect main", "Protect production" and "Protect release tags" carry ADR-0001 rule 11 and the trust in every release tag. They're set by hand once, and nothing notices when they change.
- **No code is scanned.** No stack runs static analysis. The code host's own scanner is free only for public repositories.
- **The interface document has no examples.** `guard:openapi` compares operations and hosts with the code. Rule 9 of `core/engineering/api-design.md` asks for an example of each request and response; no template has one and nothing checks.
- **The measures are typed by hand.** `core/process/scaling-and-measurement.md` lists four delivery measures and "Rework" (work sent back). DORA now names five, and its fifth, deployment rework rate, means something else.
- **One claim is wrong.** `core/validation.md` and cloudflare-supabase's `tech-stack.md` say `.node-version` pins the runtime. No stack ships that file; the workflows write the version inline.

**What has to stay true:**
- the core and every `SKILL.md` stay tool-free;
- an upgrade needs no edit by hand: new guards are inert until the project opts in;
- context budgets aren't raised. Measured on PR 70's branch: independent-review's Level 1 is 300 of 300, adr-review's 296, validate-acceptance's 287;
- the default stacks have no runtime dependencies, and no paid service is added;
- no check depends on the runner's speed;
- no workflow gets a token that can change a platform;
- one person keeps all this. A part that costs more to keep than it catches is left out, and said so.

## 2. Decision

**How the parts interact:**

```mermaid
flowchart LR
  subgraph declared["Declared in the project"]
    rules["Layers<br/>config/architecture.json"]
    api["Interface examples<br/>openapi.json"]
    plat["Platform settings<br/>config/platform.json"]
  end
  subgraph checks["The required check, every pull request"]
    layers["Layers and overview"]
    contract["Examples"]
    sast["Static analysis"]
    drift["Platform comparison"]
  end
  rules --> layers
  api --> contract
  plat --> drift
  host["Code host's rulesets"] --> drift
  tags["Release tags"] --> measures["Measures script"]
  issues["Issues labelled incident"] --> measures
  measures -.-> status["Status report"]

  classDef ours fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef outside fill:#F1EFE8,stroke:#5F5E5A,color:#2C2C2A
  class rules,plat,api,layers,contract,sast,drift,measures ours
  class host,tags,issues,status outside
```

### How the new guards arrive

1. **Every new guard arrives off, and the files that decide what it checks are the owner's to change.**
   - Five new opt-in keys (ADR-0001 rule 3): `layers`, `techStack`, `contractExamples`, `staticAnalysis`, `platformDrift`. A new scaffold sets every key its stack carries, except `platformDrift`: its setup steps turn that on once the rulesets exist.
   - Each guard's script, settings, rules and lockfile are control files on every stack. In an upgraded project, a path new to that list only warns until its guard's key is on.
   - A guard that reads a page under `docs/` also runs on a docs-only change, `guard:openapi` included.
   - A key the playbook later retires stays accepted, and does nothing, until the next major release.

   *Enforced by* `guard:opt-in`, `guard:control-files`, `guard:workflows` and `guard:upgrade`.

### The architecture

2. **A project ranks its quality attributes, and a scenario is an ordinary acceptance criterion** (BP-02).
   - The charter template gains a ranked list of three to five attributes (for example security, then cost, then speed). When two conflict, the higher one wins.
   - A scenario names the trigger, the response and a number. It is a row `QAS-nn` in the requirement's existing criteria table, with its proof beside it. **validate-acceptance** already reads every row, so it needs no new text.
   - The guidance is a new standard, `core/process/quality-attributes.md`, loaded only by **decompose-requirements** (221 of 300).

   *Enforced by* `guard:adr-trace` (it accepts `QAS-nn` beside `AC-nn` and `SEC-nn`); `review`: the ranking and the numbers.
3. **The architecture reviewer judges against that ranking** (BP-03). The role shipped early, in PR 70. A design that serves a lower attribute at a higher one's cost is a finding. This replaces words in the role's existing row, line for line. *Enforced by* `review`.
4. **ADRs come back** (BP-04).
   - The template gains **Revisit when** (the event that would change the answer) and **Review by** (a date, or "none" with a reason).
   - Two statuses are added. **Rejected**: considered and refused, kept so it isn't proposed again. **Deprecated**: built and still in force where used, but not for new work. Only a built ADR can become Deprecated, and it's held to the same trace as before.
   - A passed date warns, from 14 days before. It never fails the check, Health or Release (D5). **status-report** lists the passed ones, so somebody reads them.
   - The statuses are defined by rewriting existing lines of `core/process/decisions-and-reviews.md`, with no line added.

   *Enforced by* `guard:dated`, for ADRs in force; `guard:adr-trace`; `guard:budgets`.
5. **Each technology has a ring, a review date and an exit cost** (BP-06).
   - The tech-stack table gains Ring (Adopt, Trial or Hold), Review by, and Exit cost (what leaving takes, in a few words). Platforms and runtimes get rows too, seeded per stack, not only packages.
   - With the key on, an empty table or a missing cell fails. A passed date warns, as in rule 4.
   - The charter's constraints gain a **data region** row: where personal data is stored.

   *Enforced by* `guard:tech-stack`, from `techStack`; `review`: the data region.
6. **One file declares the parts of the code. The check fails on a forbidden import, and on a part the overview doesn't name** (BP-15, BP-05).
   - `config/architecture.json` lists each layer: its paths, the layers and outside packages it may import, and names it may not use.
   - Every code file git tracks is in exactly one layer, except tests and files the playbook syncs. Anything else left out needs a reason. A run that read no file fails.
   - The guard may report too much, never too little. Python is read from its syntax tree. JavaScript and TypeScript are read as raw text, strings included, so a misread can't hide anything. An import whose target isn't a literal fails.
   - Forbidden names cover code that is joined instead of imported: `src/core.js` may not use the page, the network or browser storage.
   - `docs/architecture/overview.md` gets short sections (purpose, context, parts, main flows, where it runs, known risks) and must name every layer in the file.
   - It isn't a security boundary: it keeps honest code tidy.

   *Enforced by* `guard:layers`, from `layers`.

### Contracts and scans

7. **Every documented example is true** (BP-16, first half).
   - Each operation in `docs/api/openapi.json` has an example of its request body, of a success and of an error response, wherever the document describes one. A response with no body needs none.
   - Each example is checked against its own schema by a small checker with no dependencies. It knows a fixed list of schema words and **fails on any other**, so it can't pass what it didn't read.
   - The key needs `openApi` on. agent-bot serves nothing, so it carries no such guard.
   - Sending the examples to the running app isn't built now (D3).

   *Enforced by* `guard:contract-examples`, from `contractExamples`.
8. **Events and webhooks have one written contract** (BP-16, second half). A new standard, `core/engineering/events-and-webhooks.md`:
   - delivery is at least once, so every event has a stable ID, and a receiver ignores one it has handled for as long as the sender may retry;
   - an event has a type, a time, a schema and a version, and changes by addition;
   - a webhook goes over https, signed with one fixed algorithm over its ID, its timestamp and the raw body. The receiver limits the body's size, compares in constant time, refuses a timestamp more than five minutes off either way, and only then parses it;
   - secrets are random, one per endpoint, and kept under baseline rule 6. They may overlap while they rotate, but a leaked one stops at once;
   - a sender treats a customer's address as untrusted (baseline rule 9): no internal address, no unchecked redirect.

   No stack sends or receives webhooks today, so no code ships. The standard lists the hostile cases a first receiver must refuse. *Enforced by* `review` (the security reviewer), until a stack ships one.
9. **Static analysis runs on every code change** (BP-17, first part).
   - One analyzer covers JavaScript, TypeScript and Python: Semgrep Community Edition, with only the playbook's own rules, written for the baseline (about 15 to start). No rule is fetched, and its metrics and its version check are off, so a scan contacts nobody.
   - A finding fails. **So does anything it didn't read:** the guard makes its own list of source files and compares. A skipped, broken or half-read file, or an empty scan, fails.
   - A suppression needs a reason on its line, and every new one is named in the pull request's summary.
   - Its lockfile in `tools/sast/` is held to the usual rules: exact pins, hashes, one index, prebuilt packages only, 14 days old, listed in the SBOM. **The dependency guards don't read such a file today, so they're extended, on all three stacks.** The key needs `dependencyGuard` on.
   - It's the last step of the required job, with no secret and no saved token. The local check says it didn't run there. It doesn't see SQL, or scripts inside HTML.

   *Enforced by* `guard:static-analysis`, from `staticAnalysis`; `guard:dependencies`, `guard:dependency-age`, `guard:sbom` and `guard:workflows`. This repository's own check runs a bad and a good sample of each rule.
10. **The security practices are mapped, and every project says how to report a hole** (BP-17, last part).
    - A new `core/security/ssdf-map.md` maps NIST's Secure Software Development Framework 1.1 to the playbook's rules, and names what isn't covered.
    - New scaffolds get a seeded `SECURITY.md`: how to report privately, and what to expect.
    - A new cloudflare-supabase scaffold's smoke test checks the response headers of baseline rule 12b, on staging and production. A scan of the running site isn't built now (D3).

    *Enforced by* `review`; the headers by the smoke test, which Release already waits for.

### Operations

11. **Platform settings are declared, and each pull request compares them, read-only** (BP-27, Q-1, D1).
    - `config/platform.json` declares the code host's rulesets: name, target, enforcement, and the rules in each. Each stack ships its own expected values, "Protect production" included where it has one, and the setup steps point to the file.
    - A step of the required job compares them, with the job's own read-only token. Where a project has Health, Health compares too, so a quiet project is covered. There's no new workflow, schedule or issue.
    - A difference, or a ruleset that's missing, fails. **"Couldn't read" fails too; it's never "matches".** If the host's plan has no rulesets, the project records that as an expiring exception and a risk, not a match.
    - A read-only token can't see everything: who may bypass a ruleset, the host's workflow permissions, environments and collaborators, or any other platform. Those go in the file's `byHand` list: the setting's name, the role that checked it, the date, and "as expected: yes or no", never the value or a person's name. An entry older than 92 days follows ADR-0001 rule 12: it warns in the check, and fails in Health and at Release. **status-report** lists it on every stack.
    - In a public repository, or when that can't be read, the output says only "settings differ". The owner runs the script locally for the detail.

    *Enforced by* `guard:platform-drift`, from `platformDrift`; `guard:dated` for `byHand`; `guard:workflows`.
12. **The check's duration is a measure, and the runtime stays pinned in the workflows** (BP-12).
    - The measures script (rule 13) reports the median duration of the full check, from the code host's records. Drafts, docs-only runs and cancelled runs aren't counted. No duration ever fails a check. The fast tier runs locally, so it isn't recorded.
    - The wrong claim in §1 is corrected: the workflows pin the runtime, and they're control files. A separate version file isn't built now (D3).

    *Enforced by* `guard:measures`; `guard:wrong-claims`, for the old text.
13. **A script computes DORA's five delivery measures, where releases are recorded** (BP-34, first half).
    - It ships on cloudflare-supabase, the one stack with a Release workflow. The other two record no deploy or rollback, so a figure there would be a guess.
    - It covers the last 90 days, writes nothing and only reads. It counts a release tag only if ADR-0001 trusts it, and an incident only if the owner labelled the issue `incident`. An issue Smoke or Health opened doesn't count until then.

    | Measure | How it's computed |
    |---|---|
    | Lead time | The median time from a commit to the first release that has it |
    | Frequency | Releases per week. One with no new commit is a rollback, and isn't counted here or in lead time |
    | Change failure rate | The share of releases that were live when an incident was opened, each counted once |
    | Recovery time | The median from an incident's opening to its final close. One still open prints "unresolved" |
    | Rework rate | The share of releases that were rollbacks, or shipped while an incident was open |

    - Each figure prints with its count, or "no data", or "couldn't read". None is ever a false 0, a target or a gate.
    - The definitions replace the old ones in `core/process/scaling-and-measurement.md`, line for line. Its own "Rework" becomes "Work sent back".
    - Unit cost isn't computed now (D3). This rule doesn't wait for ADR-0003, which is deferred.

    *Enforced by* `guard:measures`: fixtures with answers worked out by hand.
14. **One supported version** (BP-34, second half). The newest playbook release is the supported one. Fixes go there and aren't backported. **status-report** says when a project is behind a release that's more than 90 days old, by its tag's date. `core/process/playbook-versions.md` says so. *Enforced by* `review`; `guard:upgrade` keeps proving the path from the last release.

### 2.1 What this ADR does not do

- It doesn't change `jpao` or its portable checker: projects without a stack adapter get none of these guards.
- It doesn't add paging, service-level objectives, or an incident practice (ADR-0003, deferred), and depends on none of them.
- It doesn't turn existing opt-ins on by default.

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Do nothing** | Rejected: layers, settings and measures stay claims that nobody checks |
| **B: All eleven practices, each with its own tool** (import-linter, a JavaScript dependency analyzer, a contract-test framework, infrastructure as code) | Rejected: four or more dependencies in stacks that have none, each to upgrade and assess |
| **C: Small guards on declared files, and one pinned analyzer (chosen)** | Reads files with the runtime each stack already has. Only static analysis needs a tool, because writing a parser would be worse |
| **D: Infrastructure as code for platform settings** (Q-1 b) | Not the default: it needs a token that can change production, and a place to keep state. An Advanced project may choose it in its own ADR |
| **E: A weekly job that opens an issue** (draft v1) | Not recommended (D1): the playbook advises against the host's schedules, which skip runs and stop on quiet public repositories. It would need a second check to notice it had stopped |
| **F: The code host's own scanner** | Rejected as the default: on private repositories it needs a paid plan. A public project may add it |
| **G: Fetch the analyzer's public rule packs** | Rejected: rules change under a pinned tool, and every run needs the vendor's site |

## 4. Security (against the baseline)

No new secret, and no token that can write anything. One new development tool, the analyzer, which brings 66 other packages. It gets a supplier assessment before the build (baseline rule 34) and never reaches production.

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| The guards' own rules | A pull request the agent writes | Agent session → `main` | The agent widens a layer, empties an analyzer rule, or edits an expected setting | Rule 1: all are control files on every stack, so the owner reviews them (`guard:control-files`) |
| The required check job | The analyzer and its packages | Registry → CI | A compromised package runs in CI | Rule 9: the lockfile checks, extended to read it (`guard:dependencies`, `guard:dependency-age`); last step, no secret, no saved token (`guard:workflows`) |
| The same, later | An advisory for one of those packages | Registry → CI | A known hole stays in place | The SBOM lists them, so the advisory scan sees them. The playbook raises the pin in a patch release; until a project takes it, it may turn the key off under an expiring exception |
| What the analyzer reads | A file or comment written to blind it | Agent session → `main` | Code passes unread | Rule 9: unread means failed; suppressions are shown (`guard:static-analysis`, hostile fixtures) |
| Branch and tag rules | A change on the platform | Platform → project | Protection is weakened and nobody notices | Rule 11 (`guard:platform-drift`). The step's own code is a control file |
| What a read-only token can't see | The same | Platform → project | Someone is added to a bypass list | `byHand`, dated; stated as a limit, not hidden |
| Weaknesses, in a public repository | The run's log and the committed file | Private → public | They tell everyone what's unprotected | Rule 11: no detail in public output, and no values or names in the file |
| A webhook receiver or sender | The internet | Outside → service | Forged or replayed events; a request steered inside | Rule 8, checked by the security reviewer |

## 5. Privacy

The measures read commit and issue times, and name no person. `byHand` records a role, not a name. The charter's data region row records where personal data already is.

## 6. Reliability

- The guards that read files need no network. Two steps do: the platform comparison needs the code host, and the analyzer needs the package registry on every code change.
- Measured for this ADR and its reviews: installing the analyzer takes 8 to 11 seconds and about 350 MB, and a small scan about 3 seconds.
- **If the registry is down**, a cache keyed to the lockfile usually carries the install, and it retries once. If it still can't install, the job fails and says so. A fix that can't wait turns the key off with an expiring exception, in the same pull request.
- Every step has a time limit, and together they fit inside the job's (`guard:workflows`).
- **Turning one off:** its opt-in key, with an expiring exception.
- **Rolling back the playbook release:** reverting its one pull request isn't enough once a project has opted in, because the older guard refuses keys it doesn't know. The revert also removes the new keys and adds their exceptions. `core/process/playbook-versions.md` gets the steps, and `guard:upgrade` runs them.

## 7. Accessibility

No interface changes. Reports are plain text and Markdown tables.

## 8. Measures

- Every new scaffold passes with its keys on, and every stack upgrades from the last release with no edit by hand (`guard:upgrade`).
- After one quarter on a real project: how many findings each guard raised, and how many were false. A guard with none, or mostly false ones, is reviewed.

## 9. Consequences

- Moving code between layers means editing a control file, which the owner reviews. That's the point, and it adds a step.
- The JavaScript reader reports a forbidden name even in a string or a comment beside code. The fix is to reword it.
- Changing a ruleset on purpose turns pull requests red until `config/platform.json` says the same.
- On agent-bot and python-service, which have no Health, a quiet project learns of a changed ruleset at its next pull request, or when the owner runs the script.
- The rework figure misses a fix shipped after its incident was closed. The script prints that beside it.
- The playbook now maintains its own analyzer rules, and fifteen catch less than a commercial pack.
- Existing projects get nothing until they opt in, and must fill in tables first.

| Rule | A project opts out by | The playbook retires it by |
|---|---|---|
| 1, 2, 3, 8, 10, 14 | Nothing to opt out of: how guards ship, standards and review | Removing the standard |
| 4 | "Review by: none", with a reason | Removing the dated item |
| 5, 6, 7, 9, 11 | Not setting the key; once set, an expiring exception | Removing the guard. Its key stays accepted until the next major release (rule 1); the tables and files stay useful |
| 12, 13 | Not running the script | Removing the script |

## 10. Plan

Building starts after this ADR is accepted, PR 70 is merged, and the release after it is out. ADR-0002's build changes some of the same files, so it goes first and this one rebases. Nothing here waits for ADR-0003.

| Phase | What | Exit condition | Who |
|---|---|---|---|
| 1 | Rules 1 to 6: how guards arrive, and the architecture | REQ-009's criteria pass on every stack | Agent builds; owner merges |
| 2 | Rules 7 to 10: contracts and scans | REQ-010's criteria pass; the analyzer's supplier assessment is approved | Agent builds; owner approves the supplier and merges |
| 3 | Rules 11 to 14: settings and measures | REQ-011's automated criteria pass | Agent builds; owner merges |
| 4 | Its own playbook release | Upgraded from the last release with no edit by hand. If it's a major one, these five keys stay off in it and turn on at the next | Owner releases |
| 5 | Check by hand, on a throwaway repository: change a ruleset, see the check fail, restore it, see it pass | The checklist in [verify-by-hand.md](../../adr/verify-by-hand.md) passed | Owner |

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| (drafted after the reviews) | | | |

## 12. Reviews

Every finding and its outcome: [round 1's resolution](../2026-12-30-adr-0004-review/round1-resolution.md). Blocking conditions only, here:

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|
| Developer | Round 1: go, with conditions | DEV-01 to DEV-05 | Lockfile guards extended (rule 9); version file cut (rule 12); reader hides nothing (rule 6); guards run on docs-only changes (rule 1); no new workflow (rule 11) |
| Security | Round 1: go, with conditions | SEC-01, SEC-02 | Rule 9; no detail in public output, no values in the file (rule 11) |
| SRE | Round 1: go, with conditions | SRE-01 to SRE-03 | The weekly job is gone (rule 11, D1); measures redefined and limited to one stack (rule 13); rule 9 |
| Architect | Round 1: go, with conditions | ARCH-01 to ARCH-04 | No line added (rule 4); rule 12; new control paths only warn at first (rule 1); rule 9 |

**Carried findings from ADR-0001's review:**

| Finding | Answer |
|---|---|
| ARCH-03 (blocking): context budgets | No budgeted skill at its limit loads a new line: scenario rows use the existing table (rule 2), the reviewer's row and the statuses replace existing lines (rules 3 and 4), and other new text is in new standards. `guard:budgets` holds it |
| ARCH-07: every rule names its enforcement | Each rule ends with guard IDs or `review` |
| ARCH-09: one practice per criterion | BP-16, BP-17 and BP-34 are split across rules, and REQ-009 to REQ-011 will hold one practice per criterion |
| ARCH-10: BP-23 is in Release A | Not in this scope |
| ARCH-11: DORA measures belong here | Rule 13 |
| ARCH-12: exit cost | §9 |
| DEV-13: no wall-clock budgets | Rule 12: a duration is reported and never fails |

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | How are platform settings watched? (Q-1) | (a) a declared file, compared read-only on each pull request and by Health. No new workflow; a quiet project without Health finds out later (b) the same file, compared by a weekly job that opens an issue. It covers quiet projects, but needs a schedule the playbook advises against, permission to write issues, and a second check that it still runs (c) infrastructure as code, which needs a token that can change the platform | (a): the least to keep, and it can't stop unseen. (c) stays open to an Advanced project, by its own ADR | |
| D2 | Which static analyzer? | (a) Semgrep Community Edition, pinned, with our own rules: free, works on private projects, contacts nobody, but 67 packages to keep current, and 15 rules to write (b) the code host's scanner: free only on public repositories (c) none; review only: nothing to keep, nothing scanned | (a): no code is scanned today, and it runs where there's no secret | |
| D3 | Leave these five parts out for now? | (a) yes, all: **a scan of the running site** (a third-party container that holds staging's secret; the smoke test checks the headers instead); **unit cost by script** (the costs are typed by hand anyway); **sending the examples to the running app** (python-service's tests already call it, and a real handler could write data); **a runtime version file** (it breaks upgrades and the smoke test after a rollback, to replace a pin that works); **measures on agent-bot and python-service** (nothing there records a deploy) (b) build any you name, at that cost | (a). The scan comes back when a project has its own public server or sign-in, or takes payments; the others when a project asks | |
| D4 | How long is an older playbook version supported? | (a) only the newest release (b) also the previous major, for six months | (a): one maintainer; upgrades are tested and need no edits by hand | |
| D5 | What happens when an ADR's or a technology's review date passes? | (a) a warning, listed in the status report; this amends ADR-0001 rule 12 (b) Health fails and Release is blocked, as rule 12 does for drills | (a): an old decision isn't an emergency, and shouldn't stop a fix from shipping | |

## 14. References

- [REQ-004](../../requirements/REQ-004-release-d-architecture.md); the reviews in `docs/research/2026-12-30-adr-0004-review/`
- [DORA's software delivery metrics](https://dora.dev/guides/dora-metrics/)
- [Standard Webhooks specification](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- [GitHub: code scanning on private repositories](https://docs.github.com/en/code-security/reference/code-scanning/troubleshoot-analysis-errors/private-repository-enablement); [REST API for rules](https://docs.github.com/en/rest/repos/rules) (who sees the bypass list)
- [ZAP baseline scan](https://www.zaproxy.org/docs/docker/baseline-scan/); [NIST SSDF](https://csrc.nist.gov/projects/ssdf)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|
| | | |

## 16. Implementation notes

None yet.
