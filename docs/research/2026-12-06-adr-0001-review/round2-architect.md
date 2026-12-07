# Architect review, round 2: ADR-0001 draft v2 and REQ-001 to REQ-004

## Verdict: go, with conditions

The scope split (C2), rule 3's opt-in model and the guard-ID registry answer round 1's blocking findings in principle. Two gaps are left in how they're built. First, the registry has one shape (ID → stack test file), but the ADR's own IDs include checks that run only in this repository, and no adapter schema exists for the map to go in. Second, opt-in keys go in an unvalidated seed file, so a misspelled or deleted key makes a guard skip without any error. Both are small to fix in the text. Owner decisions D7 to D9 are still blank (§13:277–279) and must be decided before acceptance.

## Round-1 findings

| ID | Status | Note |
|---|---|---|
| ARCH-01 | Closed | Rule 1, third bullet (ADR:77); REQ-001 AC-1 includes the `(stack: cloudflare-supabase)` fixture, which still fails `VENDORS` (`validate.py:26`) |
| ARCH-02 | Still open | The registry is decided (ADR:72, 76), but it can't hold its own IDs, and "its schema" doesn't exist. Closes with ARCH-R2-01 |
| ARCH-03 | Closed | §1:43, 51; rule 15 (ADR:151); AC-23. Measured again here: 299, 295, 286, 189. Release A changes `security-baseline.md` (W-3, W-4, W-5, W-9; baseline rule 3), which independent-review loads at 299/300, so only line-for-line replacements fit there. See C-1 |
| ARCH-04 | Closed | Rule 3 (ADR:81–89) is family-wide; edits to seed files are banned; the upgrade check is now a guard (`guard:upgrade`). D7(a) is the one stated exception, and it is honest about it. See ARCH-R2-02 and B-2 for the gaps |
| ARCH-05 | Closed (deferral accepted) | No part of Release A needs AI-adapter files now that the sandbox has moved. REQ-002:32 carries the finding with its mechanism named, and REQ-002 AC-2 makes ADR-0002 answer it. See B-4 |
| ARCH-06 | Closed | Diagram (ADR:59–70); §10 phase 3; a "Depends on" line in each REQ |
| ARCH-07 | Still open (minor) | Three of the ADR's own "Enforced by" lines use neither a guard ID nor `review`: rule 2, "a selftest grep" (ADR:80); rule 13, "the changelog-order check … and `AGENTS.md`" (ADR:146); rule 14, "`core/validation.md` … and the diff-only review" (ADR:147). **Closes when** each one names an ID (for example `guard:changelog`, `guard:wrong-claims`) or says `review` |
| ARCH-08 | Closed | ADR:55, rule 15, §3 C2, D4–D6 moved. See B-3 on length |
| ARCH-09 | Closed | One row per rule in §11; one practice per criterion; AC-24. See B-1: the trace step never runs on the PRs that change `docs/` |
| ARCH-10 | Closed | Rule 2; REQ-004:109 |
| ARCH-11 | Closed | §8:203 |
| ARCH-12 | Closed | §9 table (ADR:212–224); REQ-00x AC-1. See ARCH-R2-02 on opting out by deleting a key |
| ARCH-13 | Closed | Rule 8, last bullet; REQ-001 "Why" |
| ARCH-14 | Closed | §10 phase 1; rule 13 |
| ARCH-E1 | Closed | Rule 13 no longer claims the changelog check proves the upgrade |
| ARCH-E2 | Closed | Rule 1 |
| ARCH-E3 | Closed | §1:38 |
| ARCH-E4 | Closed | §6:189–190 |
| ARCH-E5 | Closed | Rule 3 |

## A. New blocking issues

**ARCH-R2-01: The guard registry can't represent the ADR's own guards, and it has no schema.**
- **IDs with no stack file.** Rule 1 maps ID → test file in each stack's `adapter.json` and checks the file is `sync` in that stack's `files.json` (ADR:76, 79). But several IDs aren't project files at all: `guard:enforced-by` and `guard:budgets` are in `validate.py`, and `guard:upgrade` and `guard:trace` are selftest steps (ADR:72). If `core/process/context-loading.md` cites `guard:budgets`, rule 1 fails it, or every stack must map it to a misleading `null`.
- **Sub-guards.** `guard:health-fails-loud` is "in `guard:workflows`" (ADR:115).
- **No schema.** `schemas/` has no adapter schema (`ls schemas`: index, profile, project, skill, workflow); `adapter.json` is checked ad hoc (`validate.py:118–129`).
- **The map can be wrong unnoticed.** Many IDs share one file, so the check proves the file ships, not the guard.

**Condition:** the ADR decides:
1. two scopes, `project` (in each stack's `adapter.json`) and `playbook` (one registry in this repository, for example in `index.json`);
2. a new `schemas/adapter.schema.json` that `validate.py` applies;
3. the value is any `sync` file, a test or a workflow;
4. each guard's test title contains its ID, and `validate.py` checks that the mapped file contains that ID.

**Test:**
- a core line citing `guard:budgets` passes with no stack entry;
- an ID in neither registry fails;
- `"guards": {"secrets": 5}` fails the schema;
- renaming the `guard:rls` test title fails the check and names the ID.

**ARCH-R2-02: An opt-in key can be misspelled or deleted, and the guard then skips without any error.**
- Rule 3 puts opt-ins in `tests/playbook.config.mjs` or `playbook_config.py` (ADR:82). That file is a free-form seed object with no schema (`playbook.config.mjs:4–67`).
- A missing key "skips and prints the key's name" (ADR:82). So `migrationGuardFrom: 2` (misspelled), or a key an agent later deletes, gives the same skip as a project that never opted in. This is the fail-open pattern that SEC-1 forbids for parsers.
- The config file is not named as a control file (rule 11's list, ADR:139). It is covered only by implication, because the quarantine list lives in it.
- `.playbook.json` already has a schema that rejects unknown fields (`project.schema.json:33, 105–110`).

**Condition:**
1. opt-ins are recorded in one validated place (preferably `.playbook.json` under an `optIns` object in `project.schema.json`, `additionalProperties: false`), or the config's unknown keys fail;
2. that file and the config are listed as control files;
3. removing an opt-in that was set needs an expiring exception.

**Test:**
- a misspelled key fails the check and names the key;
- deleting a set key fails without an exception;
- the upgrade fixture with no keys still passes.

## B. Should fix

- **B-1: `guard:trace` doesn't run on the PRs that change `docs/`.** `check-scope.sh:11` sends docs-only changes to `--quick`, which is "steps 1–4 only, no Node" (`selftest.sh:5`). Run the trace check in quick mode (the Python `trace_problems`, `test_docs.py:43`, needs no Node), or send `docs/adr` and `docs/requirements` to the full run. **Test:** a docs-only PR that deletes a §11 row fails Check.
- **B-2: `guard:upgrade` needs the last release tag, and Check doesn't fetch tags.** Check checks out with `fetch-depth: 2` (`check.yml:32`), but §6:188 promises the upgrade "in every selftest run". The ADR should say that Check fetches the tag, and that the step fails, never skips, when the tag is missing. It should also state the end state of inert guards: opt-ins pile up across releases into two populations, upgraded and new. Say that the next major release turns accumulated opt-ins on by default, and that the status report lists the guards that are still off.
- **B-3: The ADR is turning back into a task list.** Rules 4, 5, 7 and 9 copy REQ-001 AC-7 to AC-16 almost word for word: the list of flagged statements, the fingerprint sections, the fixture lists (compare ADR:92 with REQ-001:24). That means two copies to amend. Keep the decision and its invariant in the ADR, and the lists in REQ-001.
- **B-4: Blocking findings carried into the REQs lose their severity.** The "Carried findings" lines (REQ-002:32, REQ-003:81, REQ-004:134) list IDs without saying which were blocking. Mark them (for example "ARCH-05 (blocking)"), so that ADR-0002's reviewer can't treat them as optional. With that marking, REQ-002 to REQ-004 are an acceptable place to hold them: each REQ's AC-2 is computed, and it gates the first build PR.

## C. Nice to have

- **C-1:** say where the guard-ID grammar is written. Not `decisions-and-reviews.md`, which three skills load at 286 to 299 lines. "Writing a new guard test" in `core/validation.md` has room: its heaviest loader is at 189.
- **C-2:** rule 1's grammar has to cover all three forms "Enforced by" takes today:
  - a `## Enforced by` section (`validate.py:192–194`);
  - a table column (`security-baseline.md:11`, `principles.md:5`);
  - an inline bold paragraph (`decisions-and-reviews.md:54`).

## Checks run this session

- Context budgets, recomputed with the formula at `validate.py:151–159`.
- Every stack's `files.json` modes for its tests and workflows.
- `ls schemas`.
- `check.yml`, `check-scope.sh` and the head of `selftest.sh`.
- Tags: `v2.4.0` exists locally.
