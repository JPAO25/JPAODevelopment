# Security review, round 3 (final): ADR-0001 draft v3

**Verdict: go, with conditions.** v3 takes on all of round 2's security findings. Nothing left is a no-go: each gap is a few lines of spec plus a fixture. Three gaps are still blocking: the ratchet's escape hatch, trust in `v*` tags, and the seed `check` script. Each is a cheap way to switch a gate off, so each must be fixed in REQ-001 before the build, not left to review.

## Carried findings

| ID | Status | Note |
|---|---|---|
| SEC-01 | Owner decision (D9). **I accept it going to the owner.** | New scaffolds are covered (ADR:126-127, AC-20). For existing projects, D9 (a) leaves the gates agent-writable until the owner acts. |
| SEC-03 | Closed if D7 = (a). **I accept it going to the owner.** | If D7 = (b), a project that never sets `riskGate` stays fail-open. The owner should pick (b) only knowing that. |
| SEC-R2-01 | **Still open** (blocking) | See (1) below. |
| SEC-R2-02 | Closed | ADR:75, AC-1. The six guards that can never be `null` are fine. |
| SEC-R2-03 | Closed | ADR:113-114, AC-14/15. One note for the build: on Python, "project registry settings" must cover `--index-url` and `--extra-index-url` lines inside requirements files, not just `pip.conf`. |
| SEC-R2-04 | Closed | ADR:127,130, AC-20 hand check. |
| SEC-R2-05 | Closed | ADR:159-162. Tags are still missing as an asset: see SEC-R3-01. |
| SEC-R2-06 | **Still open** (should fix) | AC-16 caps an acceptance at 30 days after its Date, but Date is agent-written. A High accepted on 2099-01-01, expiring 2099-01-20, passes. **Fix:** a Date after the run fails. Add that fixture. |
| SEC-R2-07 | Closed, whichever way D8 goes | D8 (a) is narrowed as I asked (ADR:265). It depends on SEC-R3-01. |
| SEC-R2-08 | Closed | D9 now states the severity (ADR:266). On existing projects the agent can write the monthly re-acceptance itself, so the reminder only works if the owner reads the register. That is part of the D9 trade-off. |

### (1) SEC-R2-01: the ratchet can still be dodged

- **Exceptions never really expire.** The ratchet's way out is an expiring exception in the same PR (ADR:84). Exceptions have no maximum expiry: the schema checks only the format (`project.schema.json`, `exceptions.expires`), and `playbook.test.mjs:53` uses `2999-01-01` as its known-good fixture. So the agent can opt out for good, in the same file it is lowering.
- **The whole object can go.** The opt-in table says "No object: passes" (REQ-001:74). AC-6's fixtures cover a single key being removed, not the whole `optIns` object or `.playbook.json` itself. The top-level schema has no `additionalProperties: false`, so a misspelled `optins` passes and every guard skips.

**Condition:**
- An exception that names an opt-in key expires at most 90 days after the check runs.
- The ratchet fails when the base had `optIns` and the head has none (or has no `.playbook.json`).
- An unknown top-level key fails.

**Fixtures:** an opt-in exception expiring in 2999 fails; `optIns` deleted fails; `optins` fails.

**This last round:** blocking. I don't accept it going to the owner as a decision, but it's a spec fix, not a no-go.

## New findings

**SEC-R3-01: The `v*` tags the new guards trust are agent-writable (blocking).**
- Several v3 checks trust these tags:
  - the contract timing check reads "production's last `v*` tag" (ADR:92, AC-7);
  - the ledger reads "the second parent of its tag" (AC-9);
  - rule 12 warns only for a commit that is the second parent of a tag (ADR:131);
  - D8 (a) allows a rollback only to such a commit.
- Nothing protects those tags. "Protect main" covers only the branch (`new-project.md:50`), and only `production` gets a create/update/delete restriction (`new-project.md:71`). An agent identity with write access can push `v9.9.9` on any merge commit. That lets a contract migration through early, makes dated guards only warn, and makes any commit eligible for D8's rollback.
- **Condition:** the `new-project` checklist adds a tag ruleset for `refs/tags/v*` (restrict creation, update and deletion; only the bot can bypass), and the hand check confirms the agent's tag push is refused. Every guard accepts a tag only if its commit is on `origin/production`, which only the bot can write (`release.yml:156`, `new-project.md:71`). That second check protects existing projects too, with no hand step.
- **Fixture:** a tag on a commit that isn't on `production` is ignored, and the rollback and the contract check fail.
- I don't accept it going to the owner as a decision; the fix is cheap.

**SEC-R3-02: The control-file list leaves out what the required job runs (blocking).**
- The required CI job runs `npm run check` (`templates/github/workflows/ci.yml:58`).
- That script lives in `package.json`, a seed file (`files.json:84-87`).
- `package.json` isn't in AC-20's control-file list. So the agent can drop `node --test` from `check` and every project guard goes quiet, in a PR that needs no code-owner review.
- Python is safe: `scripts/check.sh` is `sync` (python-service `files.json:239-240`).
- **Condition:** either add `package.json` to the Node stack's control files, or have the synced `ci.yml` run the six never-null guards' test files directly, as it already does for `docs` and `playbook` (`ci.yml:55`).
- **Fixture:** `guard:workflows` fails if those guards aren't run directly.
- I don't accept it going to the owner as a decision.

**SEC-R3-03: The placeholder-row exemption can hide a real row (should fix).**
- AC-16 ignores "template placeholder rows". The template marks placeholders with `{{e.g. …}}` and `YYYY-MM-DD` (`risk-register.md:23-24`). So an agent can put `{{` in a real High row and the gate skips it.
- **Condition:** ignore a row only if it is byte-identical to a row of the shipped template.
- **Fixture:** a High row containing `{{` that isn't a template row still blocks.

## Final verdict: go, with conditions

1. SEC-R2-01: cap opt-in exceptions, ratchet on removal of the whole object or file, and fail unknown top-level keys, each with a fixture.
2. SEC-R3-01: a tag ruleset, and guards accept a tag only if its commit is on `production`.
3. SEC-R3-02: `package.json` becomes a control file, or `ci.yml` runs the guards directly.
4. SEC-R2-06 and SEC-R3-03: the future-dated and placeholder fixtures in AC-16, built with the gate.
5. The owner decides D7 knowing SEC-03 reopens under (b), and D9 knowing existing projects stay agent-writable until the owner acts.

**Counts:**
- Carried findings: 6 closed, 2 still open (1 blocking, 1 should fix), 2 owner decisions I accept, 0 disagreements.
- New: 3 (2 blocking, 1 should fix).
- No-go items: 0.

**Sources read this session:**
- ADR-0001 draft v3; REQ-001; `round2-security.md`; `round2-resolution.md`.
- `schemas/project.schema.json`.
- `adapters/stack/cloudflare-supabase/`: `files.json`, `skills/new-project.md`, `templates/github/workflows/{release,ci}.yml`, `templates/tests/playbook.test.mjs`, `templates/docs/security/risk-register.md`, `templates/scripts/playbook-drift.mjs`.
- `adapters/stack/python-service/`: `files.json`, `templates/github/workflows/ci.yml`.
