# Database review, round 3 (final): ADR-0001 draft v3 and REQ-001

## Verdict: go, with conditions

Every finding my role left open is closed in v3, either directly or through the option I offered in round 2. v3 adds one inconsistency: the fingerprint opt-in is not a key. I also correct one exemption that I proposed myself. Both fit in REQ-001 wording, and neither is a no-go.

Sources read this session: the ADR (draft v3), rules 3 to 7 (`docs/adr/0001-…md:82-111`); REQ-001 AC-6 to AC-13 and its opt-in table (`REQ-001…md:23-30,60-75`); `round2-database.md`; `round2-resolution.md:46-63`; `adapters/stack/cloudflare-supabase/templates/scripts/release-check.mjs`; and `templates/db/migrations/001_foundation.sql`. I used no Postgres this round. The points below follow from the text and from round 2's reproductions.

## Findings left open by round 2

| ID | Status | Evidence |
|---|---|---|
| DB-01 | Closed | Rule 5 (ADR:98-101) and AC-8: the sync file, versioned sections, and the old, mixed and version-mismatch stubs. |
| DB-03 | Closed | AC-7: every `drop` and `rename` is flagged, a same-file revoke is exempt so `001_foundation.sql:18-19,33-34` passes, and there are fixtures for `drop table`, `rename column` and a function with its revoke. See DB-R3-01 for the drop-and-create exemption. |
| DB-04 | Closed | (a) AC-9 reads the cutoff from `$SHA`'s `.playbook.json` and has a cutoff-5 fixture. (b) The sync file creates `migration_ledger` and is applied first (rule 5, AC-8), and an upsert without it fails and names the file (AC-9). (c) The `ledger` section hashes `n` and `file` only (AC-8). |
| DB-R2-01 | Closed (my second option) | New scaffolds ship a `health()` that returns `playbook_schema()`. On an existing project, that edit is the opt-in step: ADR:99, AC-8, and opt-in table row 67. The resolver's reason for rejecting a token-checked RPC in the sync file holds: the digest is project-specific (`release-check.mjs:9`). See DB-R3-02. |
| DB-R2-02 | Closed | The check now runs in the PR, as a pre-apply `release-check` mode that apply-migration runs first, and again at Release (ADR:92, AC-7). The current-release fixture fails both in the check and in pre-apply mode. In the PR it runs "when tags are present", which is acceptable because the pre-apply step is the real gate. |
| DB-R2-03 | Closed | AC-8: a dedicated test of the sync file covers the revokes, row-level security on the ledger, and running twice. |
| DB-R2-04 | Closed | Rule 6 and AC-10: `create view` needs `security_invoker = true`, and a materialized view needs a same-file revoke. |
| DB-R2-05 | Closed | Rule 7, AC-11 and AC-13: freshness is keyed to `productionData` plus the exception, and the time is recorded only after the upload is confirmed. |
| DB-R2-06 | Closed | `version` is in the output, and a mismatch fails with the instruction (ADR:100, AC-8). |
| DB-R2-07 | Closed | AC-7: `NNN` must exist in `git ls-tree v<release>`. AC-11: the drill decrypts with the offline key. |

## New findings

### DB-R3-01 (should fix): the drop-and-create exemption hides the loss of a table's data

AC-7 exempts "a drop followed by a create of the same object in the same file". I proposed that wording in round 2. For a function or view it is right: the object is recreated and nothing is lost. For a table it is not. `drop table t; create table t (…)` passes with no header and empties `t` on production. The old code still runs, so the timing check would never have caught it, but it is exactly the destructive statement that the flag on "every `drop`" is meant to stop.

**Condition:** limit the exemption to objects that hold no data: functions (same signature), views, triggers and policies. A drop of a table, column, schema or sequence, or one with `cascade`, stays flagged even when a create follows.

**Test:** an AC-7 fixture where `drop table t; create table t (id int)` fails without the header.

**Owner decision instead?** Yes, but this is a one-line wording fix and I would rather it simply be made.

### DB-R3-02 (should fix): the fingerprint opt-in is not a key, so the ratchet doesn't cover it

Rule 3 says opt-ins are keys of `optIns` and only ratchet up (ADR:83-84). AC-6 says every guard in the opt-in table "reads its key". The opt-in table's row for `guard:fingerprint` and `guard:ledger` (`REQ-001…md:67`) reads no key. It reads "whether `health()` returns `playbook_schema()`".

Consequences:
- AC-6 can't be met as written for these two guards.
- If a later migration rewrites `health()` without the `schema` field, and does so on both databases, Release falls back to "functions only" and passes.
- Nothing fails, and `guard:opt-in` never sees the change, because `health()` lives in a migration, not in a control file.

This is the fail-open pattern that ARCH-R2-02 and SEC-R2-01 closed for every other guard.

**Condition:** add a boolean `optIns.schemaFingerprint`, set in new scaffolds and named as the opt-in step on existing projects. When it is true, `release-check` fails an old-shape pair instead of passing it. Row 67 reads the key.

**Test:** a `guard:fingerprint` stub test where `schemaFingerprint: true` with an old-shape pair fails. `guard:opt-in`'s ratchet fixture fails on true to false without an exception.

**Owner decision instead?** Acceptable. If it goes to the owner, the cost of leaving it out is that a project can drop the schema check without anything noticing.

### Nice to have (not counted)

AC-10 doesn't cover `alter view … set (security_invoker = false)`. Flag it alongside `disable row level security`.

## Final verdict: go, with conditions

1. **DB-R3-01:** limit AC-7's drop-and-create exemption to objects without data, and add the `drop table` + `create table` fixture.
2. **DB-R3-02:** make the fingerprint opt-in an `optIns` key that the ratchet covers, so that `release-check` fails the old shape once the key is set. Alternatively, send it to the owner as a decision with the fail-open cost stated.

Neither is a no-go. Counts: 10 round-2 items reviewed, 10 closed, 0 still open, 0 disagree; 2 new (0 blocking, 2 should fix).
