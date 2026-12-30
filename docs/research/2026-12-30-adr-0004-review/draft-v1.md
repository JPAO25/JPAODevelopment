# ADR-0004: Make the architecture checkable, compare platform settings with what's declared, and compute the measures

**Status:** Proposed
**Date:** 2026-12-30
**Deciders:** the owner. Written with Claude.
**Builds on:** [ADR-0001](../../adr/0001-sdlc-practices-from-five-role-review.md), rules 1, 3, 11, 12, 14 and 15, and its 2026-12-30 amendment (the architecture reviewer ships early)
**Serves:** the Definition of Success (`docs/definition-of-success.md`), items 1, 6 and 9; REQ-004, REQ-009, REQ-010 and REQ-011
**Amended by:** (none yet; dated rows in §15)
**Tracked in:** the pull request that adds this file

## 1. Context

ADR-0001 left Release D, eleven practices, to this ADR ([REQ-004](../../requirements/REQ-004-release-d-architecture.md)). What's true on `main` today:

- **The layer rule is a sentence, not a check.** `core/validation.md` lists "Layers" as enforced by `review`, until an architecture ADR names a test. No stack ships one. The code already has layers: `src/guard.mjs` under `src/bot.mjs`, and `logic.py` under `app.py`. In cloudflare-supabase, `src/core.js` is meant to be free of the page, but `scripts/build.mjs` joins it to `src/app.js` as text, so there's no import to check.
- **The overview page can go stale unseen.** `guard:docs` checks that a path named in it exists. Nothing checks that every part of the code is named.
- **ADRs never come back.** The template has no review date, and no status for a decision that was rejected or is no longer advised.
- **Platform settings live only on the platform.** "Protect main" and "Protect release tags" carry ADR-0001 rule 11. They're set by hand once, and nothing notices when they change.
- **No code is scanned.** No stack runs static analysis. The code host's own scanner is free only for public repositories.
- **The interface document has no examples.** `guard:openapi` compares operations and hosts with the code. Rule 9 of `core/engineering/api-design.md` asks for an example of each request and response; no template has one and nothing checks.
- **The measures are typed by hand.** `core/process/scaling-and-measurement.md` lists four delivery measures, "Rework" (work sent back) and cost per accepted change. DORA now names five, and its fifth, deployment rework rate, means something else.
- **One claim is wrong.** `core/validation.md` and cloudflare-supabase's `tech-stack.md` say `.node-version` pins the runtime. No `files.json` ships that file, and the workflows write the version inline.

**What has to stay true:**
- the core and every `SKILL.md` stay tool-free;
- an upgrade needs no edit by hand: new guards are inert until the project opts in;
- context budgets aren't raised. Measured on PR 70's branch: independent-review's Level 1 is 300 of 300, adr-review's 296, validate-acceptance's 287;
- the default stacks have no runtime dependencies, and no paid service is added;
- no check depends on the runner's speed;
- no workflow gets a token that can change a platform.

## 2. Decision

**How the parts interact:**

```mermaid
flowchart LR
  subgraph declared["Declared in the project"]
    rules["Layer rules<br/>config/architecture.json"]
    plat["Platform settings<br/>config/platform.json"]
    api["Interface examples<br/>openapi.json"]
  end
  subgraph checks["The check, every pull request"]
    layers["Layers and parts"]
    contract["Contract examples"]
    sast["Static analysis"]
  end
  rules --> layers
  api --> contract
  plat --> drift["Weekly platform check"]
  host["Code host's rules"] --> drift
  drift -.-> issue["One open issue"]
  tags["Release tags"] --> measures["Measures script"]
  issues["Incident issues"] --> measures
  measures -.-> status["Status report"]

  classDef ours fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef outside fill:#F1EFE8,stroke:#5F5E5A,color:#2C2C2A
  class rules,plat,api,layers,contract,sast,drift,measures ours
  class host,tags,issues,issue,status outside
```

New opt-in keys (ADR-0001 rule 3): `layers`, `architectureDocs`, `contractExamples`, `staticAnalysis`, `platformDrift`. A new scaffold sets every key its stack carries.

### The architecture

1. **A project ranks its quality attributes, and a scenario is an ordinary acceptance criterion** (BP-02).
   - The charter template gains a ranked list of three to five attributes (for example security, then cost, then speed). When two conflict, the higher one wins.
   - A scenario names the trigger, the response and a number. It is a row `QAS-nn` in the requirement's existing criteria table, with its proof beside it.
   - **validate-acceptance** already reads every row of that table, so it needs no new text and no budget.
   - The guidance is a new standard, `core/process/quality-attributes.md`, loaded only by **decompose-requirements** (221 of 300).

   *Enforced by* `guard:adr-trace` (it accepts `QAS-nn` beside `AC-nn` and `SEC-nn`); `review`: the ranking and the numbers.
2. **The architecture reviewer judges against that ranking** (BP-03). The role shipped early, in PR 70. A design that serves a lower attribute at a higher one's cost is a finding. This replaces words in the role's existing row in `core/process/decisions-and-reviews.md`, line for line. *Enforced by* `review`.
3. **ADRs come back** (BP-04).
   - The template gains **Revisit when** (the event that would change the answer) and **Review by** (a date, or "none" with a reason).
   - Two statuses are added: **Rejected** (considered and refused; kept so it isn't proposed again) and **Deprecated** (still in force where used, not for new work).
   - A passed date warns, from 14 days before, in the check, in Health and in Release's summary. It never fails any of them (D5).

   *Enforced by* `guard:dated`, for the date of an ADR in force; `guard:adr-trace`, which holds neither new status to coverage.
4. **The overview names every part of the code, and the check compares both ways** (BP-05).
   - The seeded `docs/architecture/overview.md` gets short sections: purpose, context, parts, main flows, where it runs, and known risks.
   - The parts table has a Folder column. A folder that doesn't exist fails. So does a source folder that no row names.

   *Enforced by* `guard:parts`, from `architectureDocs`.
5. **Each technology has a ring, a review date and an exit cost** (BP-06).
   - The tech-stack table gains Ring (Adopt, Trial or Hold), Review by, and Exit cost (what leaving takes, in a few words).
   - A passed review date warns, as in rule 3. A missing cell fails.
   - The charter's constraints gain a **data region** row: where personal data is stored.

   *Enforced by* `guard:tech-stack`, from `architectureDocs`; `review`: the data region.
6. **Layers are declared in one file, and the check fails on a forbidden import** (BP-15).
   - `config/architecture.json` lists each layer: its paths, the layers it may import, the outside packages it may import, and names it may not use.
   - Every source file belongs to exactly one layer. A file in none, or in two, fails, so the list can't fall behind.
   - Python imports are read from the syntax tree. JavaScript imports are read as text with comments and strings removed; an `import()` or `require()` whose target isn't a literal fails, with its line.
   - Forbidden names cover code that is joined instead of imported: `src/core.js` may not use `document`, `window`, `localStorage` or `fetch`.
   - The file is a control file.

   *Enforced by* `guard:layers`, from `layers`.

### Contracts and scans

7. **Every documented example is true** (BP-16, first half).
   - Each operation in `docs/api/openapi.json` has at least one example of its request, where it takes one, and of a success and an error response.
   - Each example is checked against its own schema by a small checker with no dependencies. It knows a fixed list of schema words and **fails on any other**, so it can't pass what it didn't read.
   - python-service also sends each request example to the app in process and compares the status and the shape of the answer. cloudflare-supabase's operations run in the database, so there only the document is checked.

   *Enforced by* `guard:contract-examples`, from `contractExamples`.
8. **Events and webhooks have one written contract** (BP-16, second half). A new standard, `core/engineering/events-and-webhooks.md`:
   - delivery is at least once, so every event has a stable ID and every receiver ignores one it has handled;
   - an event has a type, a time, a schema and a version, and changes by addition;
   - a webhook is signed over its ID, its timestamp and the raw body; the receiver compares in constant time, refuses one more than five minutes old, and only then parses it;
   - secrets are one per endpoint, kept under baseline rule 6, and can overlap while they rotate.

   No stack sends or receives webhooks today, so no code ships. *Enforced by* `review` (the security reviewer), until a stack ships one.
9. **Static analysis runs on every change** (BP-17, first part).
   - One analyzer covers JavaScript, TypeScript and Python: Semgrep Community Edition, installed in the required job from a hashed lockfile in `tools/sast/`.
   - It uses only the playbook's own rules, in `tools/sast/rules.yml`, written for the baseline (about 15 to start). No rule is fetched, metrics are off, and no account is needed.
   - A finding fails. A false positive is fixed in the rule, or suppressed on its line with a reason; a suppression with none fails.
   - A scan that read no file, or skipped one it should read, fails.
   - It's a step of the required job, as `guard:dependency-age` is, so the local check needs nothing installed.

   *Enforced by* `guard:static-analysis`, from `staticAnalysis`: each rule has one bad and one good sample.
10. **The security practices are mapped, and every project says how to report a hole** (BP-17, last part).
    - A new `core/security/ssdf-map.md` maps NIST's Secure Software Development Framework 1.1 to the playbook's rules, and names what isn't covered.
    - New scaffolds get a seeded `SECURITY.md`: how to report privately, and what to expect.
    - **Scanning the running site is not built now** (D3).

    *Enforced by* `review`.

### Operations

11. **Platform settings are declared, and a weekly job compares them, read-only** (BP-27, Q-1).
    - `config/platform.json` declares the code host's rulesets: name, target, enforcement, and the rules in each.
    - A new synced workflow, `platform.yml`, runs weekly and by hand. It uses the workflow's own token (contents read, issues write) and no secret. It opens, updates or closes one `platform` issue, and its issue step always runs.
    - A setting that differs, is missing, or can't be read is reported. **"Couldn't read" is never "matches".**
    - The host hides a ruleset's bypass list from a read-only token. That list, and every setting on another platform (hosting, database, DNS), goes in the file's `byHand` list with the expected value, who checked it and when. An entry unchecked for 92 days warns.
    - Nothing writes to a platform. The file is a control file.

    *Enforced by* `guard:platform-drift`, from `platformDrift`; `guard:dated` for `byHand`; `guard:workflows`.
12. **Tool versions come from one file, and durations are a measure** (BP-12).
    - Each Node stack syncs `.node-version` and python-service syncs `.python-version`. Every workflow reads the file. This makes the wrong claim in §1 true.
    - The measures script reports the check's median duration from the code host's own records. No duration ever fails a check (`core/validation.md`: no wall-clock budgets).
    - The fast tier is a local habit, so it isn't recorded.

    *Enforced by* `guard:workflows`: no version is written inline.
13. **A script computes DORA's five measures and the unit cost** (BP-34, first half).
    - `measures` reads release tags, commit times, check runs and incident issues, and prints a table for the last 90 days. It writes nothing and needs only read access.
    - A release made because of an incident says so: the tag's notes carry `Incident: #nn`, from a new optional input on Release, or typed by the owner on stacks where the owner tags.
    - **Definitions:** lead time is the median from commit to release. Frequency is releases per week. A failed release is one that was live when an incident a later release names began. Recovery time runs from that issue's opening to the release that names it. Rework rate is the share of releases that name an incident.
    - Unit cost is the monthly costs and the one unit declared in `config/platform.json`, each with an `asOf` date. Older than 92 days prints "stale".
    - With no data a measure prints "no data", never 0. No measure is a target or fails a check.
    - This doesn't wait for ADR-0003, which is deferred: it uses the issues that Smoke and Health open today, and any issue the owner names.

    *Enforced by* `guard:measures`: fixtures with known answers, and an empty history.
14. **One supported version** (BP-34, second half). The newest playbook release is the supported one. Fixes go there and aren't backported. **status-report** says when a project's version is more than 90 days behind it. `core/process/playbook-versions.md` says so. *Enforced by* `review`; `guard:upgrade` keeps proving the path from the last release.

### 2.1 What this ADR does not do

- It doesn't change `jpao` or its portable checker: projects without a stack adapter get none of these guards.
- It doesn't add paging, service-level objectives, or an incident practice (ADR-0003, deferred).
- It doesn't turn existing opt-ins on by default.

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Do nothing** | Rejected: layers, settings and measures stay claims that nobody checks |
| **B: All eleven practices, each with its own tool** (import-linter, a JavaScript dependency analyzer, a contract-test framework, infrastructure as code) | Rejected: four or more dependencies in stacks that have none, each to upgrade and assess |
| **C: Small guards on declared files, and one pinned analyzer (chosen)** | Reads files with the runtime each stack already has. Only static analysis needs a tool, because writing a parser would be worse |
| **D: Infrastructure as code for platform settings** (Q-1 b) | Not the default: it needs a token that can change production, and a place to keep state. An Advanced project may choose it in its own ADR |
| **E: The code host's own scanner** | Rejected as the default: on private repositories it needs a paid plan. A public project may add it |
| **F: Fetch the analyzer's public rule packs** | Rejected: rules change under a pinned tool, and every run needs the vendor's site |

## 4. Security (against the baseline)

No new secret, and no token that can write anything but one issue. One new development dependency, the analyzer, which gets a supplier assessment before the build (baseline rule 34) and never reaches production.

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| The guards' own rules | A pull request the agent writes | Agent session → `main` | The agent widens a layer, or edits an expected setting to match a weakened one | `config/architecture.json` and `config/platform.json` are control files, so the owner reviews them (`guard:control-files`) |
| The required check job | The analyzer and its packages | Registry → CI | A compromised package runs in CI | Hashed lockfile, 14-day age (`guard:dependencies`, `guard:dependency-age`), a job with no secret and a read-only token (`guard:workflows`) |
| Branch and tag rules | A change on the platform | Platform → project | Protection is weakened and nobody notices | Weekly comparison; "couldn't read" is a finding (`guard:platform-drift`) |
| The bypass list | The same | Platform → project | Someone is added and the job can't see it | `byHand`, with a date; stated as a limit, not hidden |
| The platform issue | Setting names from the host | Platform → issue text | Markup or a mention injected into an issue | Values are printed as code, cut to a fixed length, from a file, never through the shell line |
| Weaknesses, in a public repository | The platform issue | Private → public | The issue tells everyone that `main` is unprotected | In a public repository the issue says only "settings differ; see the run by hand", with no detail |
| A webhook receiver | The internet | Outside → service | Forged or replayed events | Rule 8, checked by the security reviewer |

## 5. Privacy

Nothing new is collected. The measures read commit times and issue times, and name no person. The charter's data region row records where personal data already is.

## 6. Reliability

- Every new guard reads files, with no network. The analyzer needs the package registry in CI, as `guard:dependency-age` does; if it can't install, the job fails and says so.
- Measured here: installing the analyzer took 11 seconds and 361 MB, and scanning two small files with local rules took 2 seconds with the network blocked. The step gets a five-minute limit.
- `platform.yml` has a time limit on each step and on the job. It costs about one CI minute a week.
- **Turning one off:** each guard goes off by its opt-in key with an expiring exception. The weekly job can also be disabled in the code host with no deploy.
- **Rolling back:** revert the one "Playbook vX.Y.Z" pull request (ADR-0001 rule 13).

## 7. Accessibility

No interface changes. Reports are plain text and Markdown tables.

## 8. Measures

- Every new scaffold passes with all its keys on, and every stack upgrades from the last release with no edit by hand (`guard:upgrade`).
- After one quarter on a real project: how many findings each guard raised, and how many were false. A guard with none, or mostly false ones, is reviewed.

## 9. Consequences

- Moving code between layers means editing a control file, which the owner reviews. That's the point, and it adds a step.
- The JavaScript import reader is text-based. It fails on what it can't read, so odd but valid code may need rewording.
- The playbook now maintains its own analyzer rules. Fifteen rules catch less than a commercial pack.
- Existing projects get nothing until they opt in, and must fill in tables first.

| Rule | A project opts out by | The playbook retires it by |
|---|---|---|
| 1, 2, 8, 10, 14 | Nothing to opt out of: standards and review | Removing the standard |
| 3 | "Review by: none", with a reason | Removing the dated item |
| 4, 5 | Not setting `architectureDocs`; once set, an expiring exception | Removing the guard; the tables stay useful |
| 6 | Not setting `layers`; once set, an expiring exception | Removing the guard and the file |
| 7 | Not setting `contractExamples`; once set, an expiring exception | Removing the guard; the examples stay |
| 9 | Not setting `staticAnalysis`; once set, an expiring exception | Removing the step and `tools/sast/` |
| 11 | Not setting `platformDrift`; once set, an expiring exception | Removing the workflow and the guard |
| 12 | Its own version file (drift reports it "edited") | Writing the version inline again |
| 13 | Not running the script | Removing the script and the Release input |

## 10. Plan

Building starts after this ADR is accepted, PR 70 is merged, and the release after it is out. ADR-0002's build changes some of the same files, so it goes first and this one rebases.

| Phase | What | Exit condition | Who |
|---|---|---|---|
| 1 | Rules 1 to 6: the architecture | REQ-009's criteria pass on every stack | Agent builds; owner merges |
| 2 | Rules 7 to 10: contracts and scans | REQ-010's criteria pass; the analyzer's supplier assessment is approved | Agent builds; owner approves the supplier and merges |
| 3 | Rules 11 to 14: settings, versions and measures | REQ-011's automated criteria pass | Agent builds; owner merges |
| 4 | Its own playbook release | Upgraded from the last release with no edit by hand | Owner releases |
| 5 | Check by hand: change a ruleset on a throwaway repository and see the issue open, then close | The checklist in [verify-by-hand.md](../../adr/verify-by-hand.md) passed | Owner |

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| (drafted after the reviews) | | | |

## 12. Reviews

| Reviewer | Verdict | Condition (ID) | Resolution |
|---|---|---|---|
| (round 1 pending) | | | |

**Carried findings from ADR-0001's review:**

| Finding | Answer |
|---|---|
| ARCH-03 (blocking): context budgets | No budgeted skill at its limit loads anything new: QAS rows use the existing table (rule 1), the reviewer's row changes line for line (rule 2), and new text is in new standards |
| ARCH-07: every rule names its enforcement | Each rule ends with guard IDs or `review` |
| ARCH-09: one practice per criterion | BP-16, BP-17 and BP-34 are split across rules, and REQ-009 to REQ-011 hold one practice per criterion |
| ARCH-10: BP-23 is in Release A | Not in this scope |
| ARCH-11: DORA measures belong here | Rule 13 |
| ARCH-12: exit cost | §9 |
| DEV-13: no wall-clock budgets | Rule 12: a duration is reported and never fails |

## 13. Decisions for the owner

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | Platform settings as code? (Q-1) | (a) a declared file and a weekly read-only comparison (b) infrastructure as code | (a): no token that can change a platform. (b) stays open to an Advanced project, by its own ADR | |
| D2 | Which static analyzer? | (a) Semgrep Community Edition, pinned, with our own rules (b) the code host's scanner: free only on public repositories (c) none; review only | (a): works on private projects, costs nothing, sends nothing out | |
| D3 | Scan the running staging site at Release? | (a) not now (b) a passive scan, which adds a third-party container that holds staging's access secret and a few minutes to each Release | (a): on a static site it mostly checks response headers. Reconsider when a project has its own server and sign-in | |
| D4 | How long is an older playbook version supported? | (a) only the newest release (b) also the previous major, for six months | (a): one maintainer; upgrades are tested and need no edits by hand | |
| D5 | What happens when an ADR's or a technology's review date passes? | (a) a warning, everywhere (b) Health fails and Release is blocked, as ADR-0001 rule 12 does for drills | (a): an old decision isn't an emergency, and shouldn't stop a fix from shipping | |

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
