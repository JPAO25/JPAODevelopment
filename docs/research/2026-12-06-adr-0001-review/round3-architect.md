# Architect review, round 3 (final): ADR-0001 draft v3 and REQ-001 to REQ-004

## Verdict: go, with conditions

Every finding my role left open is closed in v3. The two-registry design and `optIns` fit the schemas and the tool-free core. One new should-fix gap (ARCH-R3-01) is a build detail that belongs in REQ-001 AC-6. It doesn't block acceptance. The other condition is D7 to D9, which are still blank (ADR §13:264–266).

## Round-2 findings

| ID | Status | Evidence |
|---|---|---|
| ARCH-02 | Closed | Guard-ID paragraph (ADR:72); rule 1 (ADR:74–80); REQ-001 AC-1 |
| ARCH-07 | Closed | Rule 2 cites `guard:wrong-claims` and `guard:enforced-by` (ADR:81). Rule 13 cites `guard:changelog`, `guard:upgrade` and `review` (ADR:132). Rule 14 says `review` (ADR:133). Rules 1 to 15 all start with IDs or `review` |
| ARCH-R2-01 | Closed | Two scopes: project guards in `adapter.json`, playbook guards in `index.json` (ADR:72). New `adapter.schema.json` (ADR:76). The value can be any `sync` file, and it must contain a test named for the ID (ADR:75). AC-1 has all four of my tests and adds the `null`-reason cases. See ARCH-R3-02 for a small gap on the playbook side |
| ARCH-R2-02 | Closed | `optIns` is in `.playbook.json` with `additionalProperties: false` (ADR:83). A ratchet stops lowering without an expiring exception (ADR:84). Both files are control files (ADR:126; AC-20). AC-6 has the misspelled-key and base-vs-head fixtures. The no-keys upgrade case is in AC-5 and the opt-in table (REQ-001:74). See ARCH-R3-01 |
| B-1 | Closed | Rule 15 (ADR:138); AC-24 adds quick mode and the docs-only fixture |
| B-2 | Closed | Check fetches the tag, and a missing tag fails (ADR:89; AC-5, broken once by deleting it). Rule 3's last bullet defines the end state (ADR:87) |
| B-3 | Closed | §2 now gives each rule's decision, invariant and IDs. The lists live in REQ-001 (for example, rule 4 points to AC-7's list). One copy remains: rule 6's case list (ADR:104) repeats AC-10. It's short; trim it if convenient |
| B-4 | Closed | REQ-002:32, REQ-003:31 and REQ-004:35 mark findings **(blocking)**, and AC-2 can't be Met without the reviewer or the owner |
| C-1 | Closed | Rule 1 (ADR:78): the grammar goes in `core/validation.md`, "Writing a new guard test" |
| C-2 | Closed | Rule 1 (ADR:78) and AC-1 cover all three forms |

## Decision, not task list

Yes. §2 is 15 rules, each with a decision, an invariant and its guards. Options, consequences, exit cost per rule (§9) and owner decisions are separate from the work, which is REQ-001's 24 criteria.

## Coherence: registries, `optIns`, tool-free core

- **Project guards.** Each stack's `adapter.json` gets a `guards` map. Today that file is checked ad hoc (`validate.py:118–129`), so the new `adapter.schema.json` makes it a contract like the others. That fits the repository's "Contracts stay true" rule.
- **Playbook guards.** `index.schema.json` has `additionalProperties: false` (checked this session), so the build must add a `guards` property. `index.json` is 95 lines against the Level 0 budget of 150 (`validate.py:151–153`). About 6 to 8 more lines fit, and `guard:budgets` covers them (AC-23).
- **Tool-free core.** Guard IDs contain no vendor words, and `VENDORS` scans only `core/` and every `SKILL.md` (`validate.py:186–189`). Stack facts stay in the maps (ADR:77), and AC-1 keeps the `(stack: …)` fixture.
- **`optIns`.** Exceptions already live in `.playbook.json`. The opt-in keys sit beside them, the drift script rewrites the object it read, and rule 11 makes the file a control file. The design is coherent, except for ARCH-R3-01.

## New findings

**ARCH-R3-01 (should fix): projects never apply the schema, so a misspelled `optIns` object can still fail open.**
- `project.schema.json` is applied only by this repository's `validate.py --project` (`validate.py:197–198`, `selftest.sh:83,91`).
- A project's own check reads `.playbook.json` with hand-written code (`playbook.test.mjs:31–49`, `test_playbook.py`), and its test skips when the file is absent (`playbook.test.mjs:13`, `skip: !existsSync(P)`).
- The top level of `project.schema.json` has no `additionalProperties: false` (checked this session). So `"optins": {…}` or `"optIn": {…}` passes even in the selftest. Every guard then skips "absent", which is ARCH-R2-02 one level up. The ratchet catches this only when the base already had keys.
- **Condition:** AC-6 says where the allowed keys come from in a project: a list in the synced `guard:opt-in` file, or the schema shipped as `sync`. `guard:opt-in` also fails on an unknown top-level key and on a `.playbook.json` deleted against a base that had one.
- **Fixtures:** `"optins"` fails; deleting `.playbook.json` fails the ratchet.
- **Owner:** accept as a build condition, not a no-go.

**ARCH-R3-02 (nice to have): nothing checks the playbook-side map.**
- Project maps must point at a test named for the ID (ADR:75), but a playbook guard just "maps to its step" (ADR:76).
- AC-1 has no fixture for a playbook ID whose step was renamed or removed.
- **Fix:** each `validate.py` or selftest step prints its ID, and `validate.py` checks that the mapped step contains it.

## For the owner

- No blocking finding of mine is open. ARCH-R3-01 can reach the owner as a build condition and isn't a no-go.
- D7 to D9 must be decided before Status becomes Accepted. I have no objection to the recommended options.

## Final verdict: go, with conditions

1. ARCH-R3-01 is added to REQ-001 AC-6 (allowed-key source in projects, unknown top-level key, missing file) before the build PR for rule 3 merges.
2. The owner decides D7, D8 and D9 before acceptance.
3. Optional: ARCH-R3-02's fixture in AC-1; trim rule 6's case list.

## Read this session

ADR draft v3; REQ-001 (AC-1 to AC-24, opt-in table); the carried-findings lines of REQ-002 to REQ-004; `round2-architect.md`; `round2-resolution.md`; `validate.py` (lines 8–26, 98–153, 180–198); `project.schema.json` and `index.schema.json` (top-level keys); `index.json` (line count); the `files.json` of each stack; `playbook.test.mjs:1–49`.
