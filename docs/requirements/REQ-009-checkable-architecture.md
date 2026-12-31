# REQ-009: A project declares its architecture, and the check says when the code or the decisions drift from it

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v4.0.0 ([ADR-0004](../adr/0004-checkable-architecture.md), §15)
**From:** [ADR-0004](../adr/0004-checkable-architecture.md), rules 1 to 6
**Depends on:** ADR-0004 accepted, and pull requests 70 (the architecture reviewer) and 76 (the workflow guard it builds on) merged

## Why

The layer rule, the overview page and the decisions are sentences today, and nothing says when they stop being true. The owner should learn it from the check, and no project should have to change anything by hand to take the release.

## Acceptance criteria

One practice per criterion. Each new guard has a known-bad and a known-good fixture, and is broken once on purpose. Names of new test files are proposals; the guard IDs are fixed.

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | **New guards arrive off** (rule 1). Without its key (`layers`, `techStack`, `contractExamples`, `staticAnalysis` or `platformDrift`), each guard does nothing, makes no network call and prints that it's off. A new scaffold sets every key its stack carries, except `platformDrift`. `contractExamples` without `openApi`, and `staticAnalysis` without `dependencyGuard`, fail and say what's missing. A retired key is accepted and does nothing. `core/process/playbook-versions.md` says all this, and that the major release turning the keys on lists `platformDrift`'s setup as a hand step | `guard:opt-in`, in each stack's `opt-in` test: a case per key and per combination; `guard:scaffold` | #79: `opt-in` tests, `guard:scaffold`, for `layers` and `techStack`; #81: the same for `contractExamples` and `staticAnalysis`. #PRNUM: `platformDrift`, off in a new scaffold |
| AC-2 | **An upgrade needs no edit by hand** (rule 1). Every stack, upgraded from the last release, passes its check with the code-owners file untouched. The upgraded project has a workflow of its own with the runtime version inline and the line `pip install --require-hashes -r requirements.txt`, and it still passes | `guard:upgrade` in `scripts/selftest.sh` | #79: `guard:upgrade`, three stacks |
| AC-3 | **The release can be rolled back** (rule 1; ADR-0004, section 6). A project upgrades, sets all the new keys its stack carries, then reverts by the steps written in `core/process/playbook-versions.md`, and its check passes | `guard:upgrade`: the same steps, run on each stack | #79: `guard:upgrade`, three stacks; #81: with `contractExamples` and `staticAnalysis` too |
| AC-4 | **A docs-only change runs the guards that read docs** (rule 1). A change to `docs/api/openapi.json` alone, with a false example, fails. So does removing a layer's name from the overview alone. Each guard that reads a page under `docs/` is in the docs-only step, or its path gives the full check | `guard:workflows`, in each stack's `workflows` test, with a run of `scripts/check-scope.sh` per path | #79: `guard:workflows`; #81: `contract-examples` is in the docs-only step, and a false example alone failed there on both stacks that have the guard |
| AC-5 | **A project ranks its quality attributes and writes scenarios as criteria** (rule 2). The charter template has a ranked list of three to five. A `QAS-nn` row in a requirement's criteria table is accepted like any other, and an ADR naming one that doesn't exist fails. **decompose-requirements** loads the new standard and stays within its budget | `guard:adr-trace`: a good and a missing `QAS-nn`; `guard:budgets`; `review` of the template and the standard | #79: `docs` tests, `guard:budgets`, the review |
| AC-6 | **The architecture reviewer uses that ranking** (rule 3). The role's row says that serving a lower attribute at a higher one's cost is a finding, and adds no line | `review` of the **independent-review** text; `guard:budgets` | #79: the review |
| AC-7 | **Decisions come back** (rule 4). The ADR template has "Revisit when" and "Review by". A date passed or due within 14 days warns by name; it never fails the check, Health or Release (if the owner picks D5 (a)). A malformed date, or "none" with no reason, fails. **status-report** lists the passed ones. Rejected needs no trace. Deprecated keeps it: a Deprecated ADR with an unmet requirement fails, and so does one that was never built. The statuses add no line, and the pull request shows Level 1 before and after for each skill that loads the file | `guard:dated` and `guard:adr-trace`: a fixture per case; `guard:budgets`; `review` of **status-report** | #79: `playbook` and `docs` tests, the review |
| AC-8 | **Each technology has a ring, a review date and an exit cost** (rule 5). With `techStack` on, an empty table, a missing cell or an unknown ring fails, and a passed date only warns. Each stack's seeded table has rows for its platforms and runtimes. The charter template has the data region row | `guard:tech-stack` (`tests/tech-stack.test.mjs`, `tests/test_tech_stack.py`): a fixture per case; `review` of the data region | #79: `tech-stack` tests, the review |
| AC-9 | **Every code file belongs to one layer** (rule 6). A code file git tracks that is in no layer or in two fails and is named, unless it's a test, a file the playbook syncs, or left out with a reason. A run that read no file fails. The list of file types covers each stack, `supabase/functions` and `scripts/build.mjs` included | `guard:layers` (`tests/layers.test.mjs`, `tests/test_layers.py`): a fixture per case | #79: `layers` tests |
| AC-10 | **A forbidden import or name fails, whatever is around it** (rule 6). The shipped code passes on every stack; with one use of `document`, `src/core.js` fails, naming the line. Caught too: an import after `/["]/`; a name inside `${}`, after an unterminated string, or after a spread (`[...document.querySelectorAll('a')]`); a name or import on a line starting `//` that holds `*/` or `${`. An import, re-export or `require` whose target can't be read, one with a comment before its target included, fails; so do Python's `importlib.import_module` and `__import__` with a target that isn't a literal. A URL import counts as an outside package. A property (`row.document`), a method called `fetch` and a line that is only a comment pass. The page's forbidden names include `globalThis`, `self`, `XMLHttpRequest`, `navigator`, `eval` and `Function` | `guard:layers`: each line above is a fixture | #79: `layers` tests |
| AC-11 | **The overview names every part** (rule 6). The template has the short sections of rule 6. A layer missing from `docs/architecture/overview.md` fails and is named | `guard:layers`: a layer with no mention; `review` of the template | #79: `layers` tests, the review |

## Security acceptance criteria

| ID | Who may and may not | Input accepted and refused | Limits per caller | Data stored, how long, who reads it | Sent outside, to whom | When it fails | Proof | Evidence |
|---|---|---|---|---|---|---|---|---|
| SEC-1 | (Rule 1) Only the owner approves a change to what the guards check: each guard's script, settings, rules and lockfile are control files on every stack (`config/architecture.json`, `config/platform.json`, `tools/sast/` and each new script among them) | A change to any of them is named in the pull request's summary | None: no caller | None | Nothing | With the guard's key on, a path missing from the code-owners file fails and is named. With it off, a new path only warns. A new path with no key of its own warns until the next major release | `guard:control-files`: per stack, one change to each file, and a missing path with the key on and off | #79: `control-files` tests, `guard:upgrade` with `controlFiles` on; #81: the contract and scan scripts and `tools/sast/`. #PRNUM: `config/platform.json` and its script |

## Out of scope

Projects without a stack adapter; a parser for JavaScript; a security boundary (the layers guard keeps honest code tidy).

## Ready to start (Definition of Ready)

- [x] Every criterion has its proof named
- [x] One owner
- [x] Split: the owner asked for all of ADR-0004 in v4.0.0, one pull request for each of its three parts. This is the first
- [x] Dependencies: ADR-0004 accepted; pull request 70 merged
- [x] An ADR
- [x] Security acceptance criteria filled in

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0004](../adr/0004-checkable-architecture.md), rules 1 to 6 |
| Pull requests | #79, #81, #PRNUM |
| Tests | In each stack: `layers`, `tech-stack`, `playbook`, `docs`, `opt-in`, `control-files`, `workflows`; `guard:upgrade` and `guard:scaffold` in `scripts/selftest.sh`. [The reviews](../research/2026-12-30-adr-0004-part-1-review.md) |
| Depends on | Nothing else. REQ-010 and REQ-011 use AC-1 and SEC-1 for their own keys |
