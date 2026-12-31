# ADR-0004: Make the architecture checkable, compare platform settings with what's declared, and compute the measures

**Status:** Accepted (approved by the owner 2026-12-30). Reviewed in 2 rounds. All three parts built in #79, #81 and #85 (see the [delivery record](delivery-record.md)); not yet checked by hand ([checklist G](verify-by-hand.md#g-adr-0004-platform-settings-on-the-real-code-host))
**Date:** 2026-12-30
**Deciders:** the owner. Written with Claude.
**Builds on:** [ADR-0001](0001-sdlc-practices-from-five-role-review.md), rules 1, 3, 11, 12, 14 and 15, and its 2026-12-30 amendment (the architecture reviewer ships early)
**Amends:** ADR-0001 (dated row in its §15): rule 3 (a new scaffold leaves `platformDrift` off until its setup is done); rule 13 (rolling back also takes out the new keys, §6); and rule 12 (D5: review dates of ADRs and technologies only warn)
**Serves:** the Definition of Success (`docs/definition-of-success.md`), items 1, 6 and 9; REQ-004, REQ-009, REQ-010 and REQ-011
**Amended by:** one dated row in §15 (2026-12-30: it ships in v4.0.0)
**Tracked in:** the pull request that adds this file

## 1. Context

ADR-0001 left Release D, eleven practices, to this ADR ([REQ-004](../requirements/REQ-004-release-d-architecture.md)). What's true on `main` today:

- **The layer rule is a sentence, not a check.** `core/validation.md` lists "Layers" as enforced by `review`, until an architecture ADR names a test. The code already has layers: `src/guard.mjs` under `src/bot.mjs`, and `logic.py` under `app.py`. In cloudflare-supabase, `scripts/build.mjs` joins `src/core.js` to `src/app.js` as text, so there's no import to check.
- **The overview page can go stale unseen.** `guard:docs` checks that a path named in it exists. Nothing checks that every part of the code is named.
- **ADRs never come back.** The template has no review date, and no status for a rejected or outdated decision.
- **Platform settings live only on the platform.** The rulesets "Protect main", "Protect production" and "Protect release tags" carry ADR-0001 rule 11 and the trust in every release tag. Nothing notices when they change.
- **No code is scanned.** The code host's own scanner is free only for public repositories.
- **The interface document has no examples.** `guard:openapi` compares operations and hosts with the code. Rule 9 of `core/engineering/api-design.md` asks for them; no template has one.
- **The measures are typed by hand.** `core/process/scaling-and-measurement.md` lists four delivery measures and "Rework" (work sent back). DORA now names five, and its rework rate means something else.
- **One claim is wrong.** `core/validation.md` and cloudflare-supabase's `tech-stack.md` say `.node-version` pins the runtime. No stack ships that file; the workflows write the version inline.

**What has to stay true:**
- the core and every `SKILL.md` stay tool-free;
- an upgrade needs no edit by hand: new guards are inert until the project opts in;
- context budgets aren't raised. Measured with PR 70's changes: independent-review's Level 1 is 300 of 300, adr-review's 296, validate-acceptance's 287;
- the default stacks have no runtime dependencies, and no paid service is added;
- no check depends on the runner's speed;
- no workflow gets a token that can change a platform;
- one person keeps all this, so a part that costs more than it catches is left out, and said so.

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
   - Five new opt-in keys (ADR-0001 rule 3): `layers`, `techStack`, `contractExamples`, `staticAnalysis`, `platformDrift`. A new scaffold sets every key its stack carries, except `platformDrift`: its setup steps end by turning that on, once the rulesets exist. The major release that turns every key on lists that setup as a hand step.
   - Each guard's script, settings, rules and lockfile are control files on every stack. In an upgraded project, a path new to that list only warns until its guard's key is on.
   - A guard that reads a page under `docs/` also runs on a docs-only change, `guard:openapi` included.
   - A key the playbook later retires stays accepted, and does nothing, until the next major release.

   *Enforced by* `guard:opt-in`, `guard:control-files`, `guard:workflows` and `guard:upgrade`.

### The architecture

2. **A project ranks its quality attributes, and a scenario is an ordinary acceptance criterion** (BP-02).
   - The charter template gains a ranked list of three to five attributes (for example security, then cost, then speed). The higher one wins a conflict.
   - A scenario names the trigger, the response and a number. It is a row `QAS-nn` in the requirement's existing criteria table, which **validate-acceptance** already reads.
   - The guidance is a new standard, `core/process/quality-attributes.md`, loaded only by **decompose-requirements**.

   *Enforced by* `guard:adr-trace` (it accepts `QAS-nn` beside `AC-nn` and `SEC-nn`); `review`: the ranking and the numbers.
3. **The architecture reviewer judges against that ranking** (BP-03). A design that serves a lower attribute at a higher one's cost is a finding. This replaces words in the role's existing row (from PR 70). *Enforced by* `review`.
4. **ADRs come back** (BP-04).
   - The template gains **Revisit when** (the event that would change the answer) and **Review by** (a date, or "none" with a reason).
   - Two statuses are added. **Rejected**: considered and refused, kept so it isn't proposed again. **Deprecated**: built and still in force where used, but not for new work. Only a built ADR can become Deprecated, and it's held to the same trace as before.
   - A passed date warns, from 14 days before. It never fails anything (D5). **status-report** lists the passed ones.
   - The statuses rewrite existing lines of `core/process/decisions-and-reviews.md`, with no line added.

   *Enforced by* `guard:dated`, for ADRs in force; `guard:adr-trace`; `guard:budgets`.
5. **Each technology has a ring, a review date and an exit cost** (BP-06).
   - The tech-stack table gains Ring (Adopt, Trial or Hold), Review by, and Exit cost. Platforms and runtimes get rows too, seeded per stack.
   - With the key on, an empty table or a missing cell fails. A passed date warns, as in rule 4.
   - The charter's constraints gain a **data region** row: where personal data is stored.

   *Enforced by* `guard:tech-stack`, from `techStack`; `review`: the data region.
6. **One file declares the parts of the code. The check fails on a forbidden import, and on a part the overview doesn't name** (BP-15, BP-05).
   - `config/architecture.json` lists each layer: its paths, the layers and outside packages it may import, and names it may not use.
   - Every code file git tracks is in exactly one layer, except tests and files the playbook syncs. Anything else left out needs a reason. A run that read no file fails.
   - The guard may report too much, never too little. Python is read from its syntax tree. JavaScript and TypeScript are read as raw text, strings included. An import it can't resolve to a literal target fails.
   - Forbidden names cover joined code: `src/core.js` may not use the page, the network or browser storage.
   - `docs/architecture/overview.md` gets short sections (purpose, context, parts, main flows, where it runs, known risks) and must name every layer in the file.
   - It isn't a security boundary.

   *Enforced by* `guard:layers`, from `layers`.

### Contracts and scans

7. **Every documented example is true** (BP-16, first half).
   - Each operation in `docs/api/openapi.json` has an example of its request body, of a success and of an error response, wherever the document describes one. A response with no body needs none.
   - Each example is checked against its own schema by a small checker with no dependencies. It knows a fixed list of schema words and **fails on any other**.
   - The key needs `openApi` on. agent-bot serves nothing, so it carries no such guard.

   *Enforced by* `guard:contract-examples`, from `contractExamples`.
8. **Events and webhooks have one written contract** (BP-16, second half). A new standard, `core/engineering/events-and-webhooks.md`:
   - delivery is at least once, so every event has a stable ID, and a receiver ignores one it has handled for as long as the sender may retry;
   - an event has a type, a time, a schema and a version, and changes by addition;
   - a webhook goes over https, signed with one fixed algorithm over its ID, its timestamp and the raw body. The receiver limits the body's size, compares in constant time, refuses a timestamp more than five minutes off either way, and only then parses it;
   - secrets are random, one per endpoint, and kept under baseline rule 6. They may overlap while they rotate, but a leaked one stops at once;
   - a sender treats a customer's address as untrusted (baseline rule 9): no internal address, no unchecked redirect.

   No stack sends or receives webhooks today, so no code ships. The standard lists the hostile cases a first receiver must refuse. **code-review** and **security-assessment** load it, and a reworded line of **independent-review** points to it. *Enforced by* `review` (the security reviewer), until a stack ships one.
9. **Static analysis runs on every code change** (BP-17, first part).
   - One analyzer covers JavaScript, TypeScript and Python: Semgrep Community Edition, with only the playbook's own rules, written for the baseline (about 15 to start). No rule is fetched, and its metrics and its version check are off, so a scan contacts nobody.
   - A finding fails. **So does anything it didn't read:** the guard compares with its own list of source files. A skipped, broken or half-read file, or an empty scan, fails.
   - A suppression needs a reason on its line, and every new one is named in the pull request's summary.
   - Its lockfile in `tools/sast/` is held to the usual rules: exact pins, hashes, one index, prebuilt packages only, 14 days old, listed in the SBOM. **The dependency guards don't read such a file today, so they're extended, on all three stacks.** The key needs `dependencyGuard` on.
   - It has no secret and no saved token. The required job runs the playbook's direct guards, the platform comparison (rule 11), the analyzer, then the project's own check, whose code could otherwise rewrite the analyzer's rules. **Any failure fails the job, but none stops the later steps**, with one exception: if the dependency guards fail, the analyzer isn't installed.
   - The local check says it didn't run there. It doesn't see SQL, or scripts inside HTML.

   *Enforced by* `guard:static-analysis`, from `staticAnalysis`; `guard:dependencies`, `guard:dependency-age`, `guard:sbom` and `guard:workflows`. This repository's own check runs a bad and a good sample of each rule.
10. **The security practices are mapped, and every project says how to report a hole** (BP-17, last part).
    - A new `core/security/ssdf-map.md` maps NIST's Secure Software Development Framework 1.1 to the playbook's rules, and names what isn't covered. **security-assessment** loads it.
    - New scaffolds get a seeded `SECURITY.md`: how to report privately, and what to expect.
    - A new cloudflare-supabase scaffold's smoke test checks the response headers of baseline rule 12b, on staging and production.

    *Enforced by* `review`; the headers by the smoke test, which Release already waits for.

### Operations

11. **Platform settings are declared, and each pull request compares them, read-only** (BP-27, Q-1, D1).
    - `config/platform.json` declares the code host's rulesets: name, the branches or tags each covers, enforcement, and each rule with its settings. Each stack ships its own expected values, "Protect production" included where it has one, and the setup steps point to the file.
    - A step of the required job compares them on pull requests only, so it can't stop `main` from publishing. It uses the job's own read-only token, has a short time limit and retries once.
    - Health, where a project has it, compares too, for quiet projects. Settings, `byHand` included, get their own issue there, commented on only when the difference changes, so they never hide an outage. There's no new workflow or schedule.
    - A difference, or a ruleset that's missing, fails. **"Couldn't read" fails too; it's never "matches".** If the host's plan has no rulesets, the project records that as an expiring exception and a risk, not a match.
    - A read-only token can't see everything: who may bypass a ruleset, the host's workflow permissions and environments, who and what can write, or any other platform. Those go in the file's `byHand` list: only the setting's name, the role that checked it, and the date it was found right. A wrong setting gets no new date until it's fixed. An entry older than 92 days follows ADR-0001 rule 12: it warns in the check, and fails in Health and at Release. **status-report** lists it on every stack.
    - In a public repository, or when that can't be read, the output says only "settings differ". The owner runs the script locally for the detail.

    *Enforced by* `guard:platform-drift`, from `platformDrift`; `guard:dated` for `byHand`; `guard:workflows`.
12. **The check's duration is a measure, and the runtime stays pinned in the workflows** (BP-12).
    - The measures script (rule 13) reports the median duration of the full check, from the code host's records. Drafts, docs-only runs and cancelled runs aren't counted. No duration ever fails a check. The fast tier runs locally, so it isn't recorded. The two stacks without the script don't get this measure (D3).
    - The wrong claim in §1 is corrected: the workflows pin the runtime, and they're control files.

    *Enforced by* `guard:measures`; `guard:wrong-claims`, for the old text.
13. **A script computes DORA's five delivery measures, where releases are recorded** (BP-34, first half).
    - It ships on cloudflare-supabase, the one stack with a Release workflow. The other two record no deploy.
    - It covers the last 90 days and only reads. It counts a release tag only if ADR-0001 trusts it, and an incident only if the owner labelled the issue `incident`.

    | Measure | How it's computed |
    |---|---|
    | Lead time | The median time from a commit to the first release that has it, leaving out the bot's own commits |
    | Frequency | Releases per week that ship a new commit |
    | Change failure rate | The share of releases that were live when an incident was opened, each counted once |
    | Recovery time | The median from an incident's opening to its final close. One still open prints "unresolved" |
    | Rework rate | The share of releases that were rollbacks (a commit older than the one live before it), or shipped while an incident was open |

    - Each figure prints with its count, or "no data", or "couldn't read". None is ever a false 0, a target or a gate.
    - The definitions replace the old ones in `core/process/scaling-and-measurement.md`, line for line. Its "Rework" becomes "Work sent back".

    *Enforced by* `guard:measures`: fixtures with answers worked out by hand.
14. **One supported version** (BP-34, second half). The newest playbook release is the supported one. Fixes go there and aren't backported. **status-report** says when a project is behind a release that's more than 90 days old, by its tag's date. `core/process/playbook-versions.md` says so. *Enforced by* `review`; `guard:upgrade` keeps proving the path from the last release.

### 2.1 What this ADR does not do

- It doesn't change `jpao`: projects without a stack adapter get none of these guards.
- It doesn't add or need paging, service-level objectives or an incident practice (ADR-0003, deferred).
- It doesn't turn existing opt-ins on by default, or build the five parts in D3.

## 3. Options considered

| Option | Verdict |
|---|---|
| **A: Do nothing** | Rejected: layers, settings and measures stay unchecked claims |
| **B: All eleven practices, each with its own tool** | Rejected: four or more dependencies in stacks that have none |
| **C: Small guards on declared files, and one pinned analyzer (chosen)** | Uses the runtime each stack already has. Only static analysis needs a tool |
| **D: Infrastructure as code for platform settings** (Q-1 b) | Not the default: it needs a token that can change production. An Advanced project may choose it in its own ADR |
| **E: A weekly job that opens an issue** (draft v1) | Not recommended (D1): the host's schedules skip runs and stop on quiet public repositories, so it needs a second check |
| **F: The code host's own scanner** | Rejected as the default: private repositories need a paid plan |
| **G: Fetch the analyzer's public rule packs** | Rejected: rules change under a pinned tool |

## 4. Security (against the baseline)

No new secret, and no new token or permission that can write. One new development tool, the analyzer, which brings 66 other packages. It gets a supplier assessment first (baseline rule 34) and never reaches production.

| Asset | Entry point | Trust boundary crossed | Threat | Mitigation (and its test) |
|---|---|---|---|---|
| The guards' own rules | A pull request the agent writes | Agent session → `main` | The agent widens a layer, empties an analyzer rule, or edits an expected setting | Rule 1: the owner reviews them, on every stack (`guard:control-files`) |
| The required check job | The analyzer and its packages | Registry → CI | A compromised package runs in CI | Rule 9: the lockfile checks, extended to read it (`guard:dependencies`, `guard:dependency-age`); no secret, no saved token (`guard:workflows`) |
| The same, later | An advisory for a package | Registry → CI | A known hole stays | The SBOM lists them, so the advisory scan sees them. The playbook raises the pin in a patch release; until then a project may turn the key off under an expiring exception |
| What the analyzer reads | A file or comment written to blind it, or project code that rewrites its rules | Agent session → `main` | Code passes unread | Rule 9: unread means failed; suppressions are shown; it runs before the project's code (`guard:static-analysis`, hostile fixtures) |
| Branch and tag rules | A change on the platform | Platform → project | Protection is weakened and nobody notices | Rule 11 (`guard:platform-drift`), before the project's code. The step's own code is a control file |
| What a read-only token can't see | The same | Platform → project | Someone is added to a bypass list | `byHand`, dated; stated as a limit, not hidden |
| Weaknesses, in a public repository | The run's log and the committed file | Private → public | They tell everyone what's unprotected | Rule 11: no detail in public output, no values or names in the file |
| A webhook receiver or sender | The internet | Outside → service | Forged or replayed events; a request steered inside | Rule 8, checked by the security reviewer |

## 5. Privacy

The measures read commit and issue times, and name no person. `byHand` records a role, not a name.

## 6. Reliability

- The platform comparison needs the code host, and the analyzer needs the package registry on every code change.
- Measured: installing the analyzer takes 8 to 11 seconds and about 350 MB, and a small scan about 3 seconds.
- **If the registry is down**, a cache keyed to the lockfile usually carries the install, and it retries once. If it still can't install, the job fails and says so. A fix that can't wait turns the key off with an expiring exception.
- Every step has a time limit, and together they fit inside the job's (`guard:workflows`).
- **Turning one off:** its opt-in key, with an expiring exception.
- **Rolling back the playbook release:** once a project has opted in, the older guard refuses keys it doesn't know, so the revert also removes the new keys and adds their exceptions. `core/process/playbook-versions.md` gets the steps, and `guard:upgrade` runs them.

## 7. Accessibility

No interface changes.

## 8. Measures

- Every new scaffold passes with its keys on, and every stack upgrades by itself (`guard:upgrade`).
- After one quarter on a real project: each guard's findings, true and false. A guard with none, or mostly false ones, is reviewed.

## 9. Consequences

- Moving code between layers means editing a control file, which the owner reviews.
- The JavaScript reader reports a forbidden name even in a string or a comment beside code; reword it.
- Changing a ruleset on purpose turns pull requests red. Change the setting, merge the matching `config/platform.json`, then update the other open branches, which may need approving again. A rollback pull request that can't wait carries the same edit.
- The comparison detects; it can't block. Once "Protect main" is what was weakened, a red check no longer stops a merge.
- On agent-bot and python-service, which have no Health, a quiet project learns of a changed ruleset at its next pull request, or when the owner runs the script. With Health, the host may stop its schedule on a quiet public repository.
- The rework figure misses a fix shipped after its incident was closed, and says so.
- The playbook maintains its own analyzer rules; fifteen catch less than a commercial pack.
- Existing projects get nothing until they opt in, and must fill in tables first.

| Rule | A project opts out by | The playbook retires it by |
|---|---|---|
| 1, 2, 3, 8, 10, 14 | Nothing to opt out of | Removing the standard |
| 4 | "Review by: none", with a reason | Removing the dated item |
| 5, 6, 7, 9, 11 | Not setting the key; once set, an expiring exception | Removing the guard. Its key follows rule 1 |
| 12, 13 | Not running the script | Removing the script |

## 10. Plan

Building starts after this ADR is accepted, and PR 70 is merged and released. ADR-0002's build changes some of the same files: whichever comes second rebases. Nothing here waits for ADR-0003.

| Phase | What | Exit condition | Who |
|---|---|---|---|
| 1 | Rules 1 to 6: how guards arrive, and the architecture | REQ-009's criteria pass on every stack | Agent builds; owner merges |
| 2 | Rules 7 to 10: contracts and scans | REQ-010's criteria pass; the analyzer's supplier assessment is approved | Agent builds; owner approves the supplier and merges |
| 3 | Rules 11 to 14: settings and measures | REQ-011's automated criteria pass | Agent builds; owner merges |
| 4 | Its own playbook release | Upgraded with no edit by hand. If it's a major one, these five keys turn on at the next | Owner releases |
| 5 | Check by hand, on a throwaway repository: change a ruleset, see the comparison fail while the tests still report, restore it, see it pass (REQ-011 AC-6) | Its checklist, written at build time in [verify-by-hand.md](verify-by-hand.md), passed | Owner |

## 11. Requirements

| Rule (§2) | Requirement | Acceptance criteria | Notes |
|---|---|---|---|
| 1 | [REQ-009](../requirements/REQ-009-checkable-architecture.md) | AC-1, AC-2, AC-3, AC-4, SEC-1 | |
| 2 | REQ-009 | AC-5 | |
| 3 | REQ-009 | AC-6 | |
| 4 | REQ-009 | AC-7 | |
| 5 | REQ-009 | AC-8 | |
| 6 | REQ-009 | AC-9, AC-10, AC-11 | |
| 7 | [REQ-010](../requirements/REQ-010-contracts-and-scans.md) | AC-1, AC-2 | |
| 8 | REQ-010 | AC-3, SEC-1 | |
| 9 | REQ-010 | AC-4, AC-5, SEC-2, SEC-3, SEC-4 | The job's order: also REQ-011 AC-3 |
| 10 | REQ-010 | AC-6, AC-7, AC-8 | |
| 11 | [REQ-011](../requirements/REQ-011-settings-and-measures.md) | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, SEC-1 | AC-6 is by hand |
| 12 | REQ-011 | AC-7, AC-8 | |
| 13 | REQ-011 | AC-9, AC-10 | |
| 14 | REQ-011 | AC-11 | |
| All: the acceptance gate | [REQ-004](../requirements/REQ-004-release-d-architecture.md) | AC-1, AC-2 | |

## 12. Reviews

Every finding and its outcome: [round 1](../research/2026-12-30-adr-0004-review/round1-resolution.md) and [round 2](../research/2026-12-30-adr-0004-review/round2-resolution.md). None was rejected.

| Reviewer | Final verdict (round 2) | Conditions (ID) | Resolution |
|---|---|---|---|
| Developer | Go | DEV-01 to DEV-16 (blocking: 01 to 05); DEV-R2-01 to DEV-R2-06 | Rules 1, 6, 9, 11 to 13; REQ-009 |
| Security | Go | SEC-01 to SEC-13 (blocking: 01, 02); SEC-R2-01 to SEC-R2-08 | Rules 1, 6 to 11; §9, D1, D3; REQ-010 |
| SRE | Go | SRE-01 to SRE-12 (blocking: 01 to 03); SRE-R2-01 to SRE-R2-07 | Rules 9, 11 to 13; §6, §9; REQ-011. SRE-01 is closed only under D1 (a) |
| Architect | Go | ARCH-01 to ARCH-19 (blocking: 01 to 04); ARCH-R2-01 to ARCH-R2-06 | Header, rules 1, 4 to 14, §10; REQ-009 to REQ-011 |

**Carried findings from ADR-0001's review:**

| Finding | Answer |
|---|---|
| ARCH-03 (blocking): context budgets | No skill at its limit loads a new line (rules 2 to 4 and 8), and `guard:budgets` holds it. The architect closed it in round 2 |
| ARCH-07: every rule names its enforcement | Each does |
| ARCH-09: one practice per criterion | REQ-009 to REQ-011 hold one practice per criterion |
| ARCH-10: BP-23 is in Release A | Not in scope |
| ARCH-11: DORA measures belong here | Rule 13 |
| ARCH-12: exit cost | §9 |
| DEV-13: no wall-clock budgets | Rule 12: a duration is reported and never fails |

## 13. Decisions for the owner

All five accepted as recommended on 2026-12-30.

| # | Question | Options | Recommended | Decision |
|---|---|---|---|---|
| D1 | How are platform settings watched? (Q-1) | (a) a declared file, compared read-only on each pull request and by Health. No new workflow. The pull request step can't stop unseen; Health can, on a quiet public project, and a quiet project without Health finds out later (b) the same file, compared by a weekly job that opens an issue. It covers quiet projects, but needs a schedule, permission to write issues, and a second check that it still runs (c) infrastructure as code, which needs a token that can change the platform | (a): the least to keep, with the fewest permissions. (c) stays open to an Advanced project, by its own ADR | (a), accepted as recommended on 2026-12-30 |
| D2 | Which static analyzer? | (a) Semgrep Community Edition, pinned, with our own rules: free, works on private projects, contacts nobody, but 67 packages to keep current, and 15 rules to write (b) the code host's scanner: free only on public repositories (c) none; review only: nothing to keep, nothing scanned | (a): no code is scanned today, and it runs where there's no secret | (a), accepted as recommended on 2026-12-30 |
| D3 | Leave these five parts out for now? | (a) yes, all: **a scan of the running site** (a third-party container that holds staging's secret; the smoke test checks the headers instead, but only on cloudflare-supabase: nothing checks python-service's); **unit cost by script** (the costs are typed by hand anyway); **sending the examples to the running app** (a real handler could write data); **a runtime version file** (it breaks upgrades, to replace a pin that works); **measures on agent-bot and python-service** (nothing there records a deploy; the check's duration is recorded but isn't reported) (b) build any you name | (a). The scan comes back when a project has its own public server or sign-in, or takes payments; the others when a project asks | (a), all five, accepted as recommended on 2026-12-30 |
| D4 | How long is an older playbook version supported? | (a) only the newest release (b) also the previous major, for six months | (a): one maintainer; upgrades are tested and need no edits by hand | (a), accepted as recommended on 2026-12-30 |
| D5 | What happens when an ADR's or a technology's review date passes? | (a) a warning, listed in the status report; this amends ADR-0001 rule 12 (b) Health fails and Release is blocked, as rule 12 does for drills | (a): an old decision isn't an emergency, and shouldn't stop a fix from shipping | (a), accepted as recommended on 2026-12-30 |

## 14. References

- [DORA's software delivery metrics](https://dora.dev/guides/dora-metrics/)
- [Standard Webhooks specification](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- [GitHub: code scanning on private repositories](https://docs.github.com/en/code-security/reference/code-scanning/troubleshoot-analysis-errors/private-repository-enablement); [REST API for rules](https://docs.github.com/en/rest/repos/rules) (who sees the bypass list)
- [ZAP baseline scan](https://www.zaproxy.org/docs/docker/baseline-scan/); [NIST SSDF](https://csrc.nist.gov/projects/ssdf)

## 15. Amendments

| Date | Change | Carried out in |
|---|---|---|
| 2026-12-30 | **All three parts ship in v4.0.0, and building starts now.** The owner, in the project chat: "build in all the open items for v4.0". This replaces the wait in §10 (building starts once PR 70 is released) and phase 4 (a playbook release of its own). What a project meets doesn't change: the five keys arrive off in v4.0.0, and the next major release requires them (rule 1) | §10; REQ-009 to REQ-011, "Release" |
| 2026-12-31 | **The code scan runs before the direct guards, not after them** (rule 9). The code review showed that those guards load settings files the project owns, which could rewrite the scan's rules. Only the package age check comes before the scan, and it installs nothing if that fails. The reason for the order is unchanged: none of the project's code runs first | `ci.yml` on each stack; `guard:static-analysis` |
| 2026-12-31 | **The platform comparison runs right after the code scan and before the direct guards** (rule 11; REQ-011 AC-3 said after them). It holds the job's token, and the guards load settings files the project owns. It still runs before the project's own check, and stops nothing when it fails | `ci.yml` on each stack; `guard:workflows` |

## 16. Implementation notes

### 2026-12-30: part 1, rules 1 to 6 (#79)

- **Two of the five keys exist so far**, `layers` and `techStack`. The rest come with their guards.
- **The new wording for Deprecated and for review dates** is asked only of ADRs that have the template's "Revisit when" line. An older ADR keeps its own words, so an upgrade can't fail on them.
- **A file left out of the layers can't be imported by one.** A built file git ignores can be, if a layer's paths hold it.
- **Known limits:** `guard:layers` doesn't read scripts inside HTML or component files, or follow a file started as a worker. It counts a layer as named wherever its name appears in the overview's text.
- **Code review:** [two reviewers, 28 findings, all fixed](../research/2026-12-30-adr-0004-part-1-review.md). Two later checks re-read the fixes and found four more gaps, fixed before merging.

### 2026-12-31: part 2, rules 7 to 10 (#81)

- **The analyzer is Semgrep, pinned**, with 19 rules of the playbook's own and 67 locked packages. The owner approved the supplier for this use only ([assessment](../research/2026-12-30-semgrep-supplier-assessment.md)).
- **A file with an ending the analyzer doesn't know** (`.mts`, `.cts`, `.pyw`, or none) is scanned as a copy with the usual ending, and reported under its own name.
- **A suppression belongs to its code.** When the line under it changes, the summary shows it again as new.
- **Patterns in an interface document** are held to what JavaScript and Python read alike, so one document means the same on every stack.
- **Accepted risk:** seven published advisories in packages the scanner needs, none of which can turn a finding into a pass (R-03 in each new project's risk register).
- **Known limits:** SQL and scripts inside HTML aren't scanned. The rules find risky patterns on a line, not a value's path through the program.
- **Code review:** [the report](../research/2026-12-31-adr-0004-part-2-review.md).

### 2026-12-31: part 3, rules 11 to 14 (#85)

- **The comparison looks only at what the file declares.** A ruleset, or a rule, that nobody declared warns. "main" and "the default branch" count as the same.
- **On a plan with no rulesets** it fails until `.playbook.json` has a live exception for `platform.rulesets` whose reason names a risk that's in the register. Then it says "Not available", never "match".
- **On the owner's own machine it shows the detail,** and it works before the key is set, so the setup can be checked first.
- **`byHand` entries name a role from a fixed list** (owner, maintainer, security reviewer), so a person's name can't get in.
- **The measures script is run by hand or by an agent;** no workflow runs it, so no workflow token is needed. It refuses to answer from a clone that's shallow, has no tags, or is behind the remote.
- **Lead time counts commits that aren't merges,** by the date they were committed. After a squash merge that's the merge.
- **The check's duration** is the median of the 50 newest finished runs at most, and counts a full run that failed. Drafts and docs-only runs are passed over, among the newest 200.
- **A push by the data gate isn't a release.** An incident after one belongs to the release that was live. When an incident's release can't be told, no share is given.
- **The comparison needs a clean job around it,** like the scan: only set-up steps before it, and no shell or variable for the whole job. The code scan's key needn't be on.
- **In a public repository,** only what the host answered is held back. An overdue `byHand` date and a mistake in the file are shown, because the file is public. A second, different weakness adds no comment there: the text is the same.
- **Known limits:** the comparison can't see who may bypass a ruleset, and a setting the file doesn't declare isn't compared. Two measures stand in for DORA's: recovery time counts every labelled incident, not only failed releases, and rework counts any release shipped during one. The rework rate misses a fix shipped after its incident was closed. A rollback in the host's dashboard isn't seen.
- **Code and skill review:** [the report](../research/2026-12-31-adr-0004-part-3-review.md).
