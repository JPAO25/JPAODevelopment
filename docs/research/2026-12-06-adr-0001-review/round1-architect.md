# Architect review: ADR-0001 and REQ-001 to REQ-004 (branch `adr-0001-sdlc-practices`, commit `d5f0e0b`)

## Verdict: go, with conditions

The direction is right: Release A first makes the playbook's existing claims true, and only then do later releases add rules. The 34 practices map one-to-one onto rules 3–8 with no gaps or duplicates (BP-01…BP-34, §2:66–117). Five gaps block it as written. Two are about **rule 1's own mechanism**: as specified it breaks the tool-free rule, and nothing exists for it to check against. One is the **context budgets**, which three skills have almost used up. One is **upgrade compatibility after Release A**, where seed files and seeded placeholders force work by hand inside a minor release. The last is the **AI adapters**, which have no way to ship files into a project. Each needs a decision in the ADR, not more tasks.

## A. Blocking issues

1. **ARCH-01: `(stack: <name>)` in `core/` fails the tool-free rule (§2 rule 1; REQ-001 AC-1).** `VENDORS` includes `cloudflare` and `supabase` (`scripts/validate.py:26`), and the check scans every line of `core/**/*.md` (`validate.py:186–189`). The default stack is named `cloudflare-supabase` (`ls adapters/stack`), and `\bcloudflare\b` matches it. So the escape hatch that rule 1 offers can't be written in the place rule 1 applies to.
   **Condition:** in `core/`, name **guard IDs** only (for example `guard:secrets`). Each stack adapter's `adapter.json` declares the guard IDs it ships. A core rule that only some stacks carry out says so through the adapters, not by naming a stack. **Test:** a fixture core file containing `(stack: cloudflare-supabase)` fails `validate.py`; one citing `guard:secrets` passes only when every adapter it claims declares that ID.

2. **ARCH-02: Rule 1 has nothing machine-readable to check against.** The "Enforced by" sections are free prose ("The stack adapter's engineering guard checks…", `core/engineering/configuration.md:17`; `core/security/supply-chain.md:18`). Today `validate.py` checks only that the heading exists (`validate.py:191–194`). No file lists which guards each stack ships: `adapter.json` is checked only for `defaults` (`validate.py:118–129`). Without a registry, "names a check that ships" is decided by a reviewer, which is the very state §1:22–29 complains about.
   **Condition:** the ADR decides the format: a guard-ID reference syntax in "Enforced by", plus a `guards` map (ID → test file) in `adapter.json`, added to its schema. `validate.py` resolves every ID against every stack it claims and checks that the test file exists in `files.json` as `sync`. **Test:** removing `tests/baseline.test.mjs` from one stack's `files.json` makes `validate.py` fail and name the core line.

3. **ARCH-03: The context budgets leave no room for what rules 6–8 add.** Measured in this session with the formula from `validate.py:151–159`:
   - independent-review: Level 1 is **299/300**;
   - adr-review: **295/300**;
   - validate-acceptance: **286/300**;
   - project-playbook: Level 2 is **189/200**.

   REQ-004 AC-2 and AC-3 (an Architecture reviewer row; Revisit-when, Rejected and Deprecated) land in `decisions-and-reviews.md`, which all three of those skills load. REQ-003 AC-5 (MFA, break-glass) and the `security-baseline.md` severity line land in independent-review's context. REQ-004 AC-1 (QAS) lands in `requirements-and-traceability.md`. The first work PR of Release B or D will fail the selftest. "What has to stay true" (§1:40–45) doesn't list the budgets.
   **Condition:** add "context budgets are not raised" to §1. Add a decision that new practices go in **new standard files** (for example `core/process/architecture-review.md` and `core/security/identities.md`), listed in `index.json` and loaded only by the skills that need them. Existing standards change only by replacing lines. **Test:** the existing budget check in `validate.py` passes on every work PR; the release PR shows each skill's before and after.

4. **ARCH-04: The rule that keeps upgrades compatible (D2) covers only Release A, and Release A's own criteria break it.** `package.json` is `seed` (`files.json`, all Node stacks), so per-test timeouts in the check script (REQ-001 AC-8; the script is at `templates/package.json:10`) can't reach existing projects. The risk register is `seed` (`playbook-versions.md:15`), so a machine-readable register (AC-7) is a change by hand. No project has a restore drill, so a "drill older than 92 days" guard (AC-5) fails the day it lands. Releases B to D seed files whose guards fail on placeholders (REQ-003 AC-1 and AC-5, REQ-002 AC-5, REQ-004 AC-10), and `--apply` offers new seed files (`playbook-versions.md:41`). `AGENTS.md` rule 1 makes all of these **major** releases, yet §10 numbers them 2.6 to 2.8.
   **Condition:** add a family-wide decision. Every new guard is inert until the project opts in, through a `.playbook.json` marker or an expiring exception (the existing mechanism, `playbook.test.mjs:31–39`). Otherwise the release is major. Anything that must change in a seed file is shipped as a sync file the seed file imports. **Test:** the release PR runs `--apply` on a project scaffolded from the previous tag and passes its check with **zero** edits by hand. Today nothing automates this step: `selftest.sh` has no upgrade from a previous release (grep: only `:92`, the adopt check), so add one.

5. **ARCH-05: AI adapters can't ship files (§2 rule 6, §4 threat row 3, REQ-002 AC-1).**
   - Scaffolding copies only the stack's `files.json`, and records the AI adapter as a string (`scaffold.mjs:8`, `:47`).
   - The stack lists `CLAUDE.md` in its own `files.json`, the same in every stack.
   - `adapters/ai/*` holds only `README.md` and `skills/adr-review.md` (`find adapters/ai`).
   - `generic` has nothing to configure.

   "Each AI adapter ships a sandbox config, checked by a guard" needs a new way to distribute files, through the shared engine that `validate.py:161–164` keeps identical across stacks. The ADR treats this as a single guard.
   **Condition:** the ADR decides the mechanism, for example `adapters/ai/<id>/files.json`, merged by the shared scaffold and drift engine and checked in `validate.py` 2b. It also decides what `generic` ships (a written deny list plus a self-attestation, or an exception). The selftest scaffolds every AI adapter at least once. **Test:** a scaffold with `ai=codex` gets the Codex config; deleting a deny rule fails the sandbox guard.

## B. Should fix

6. **ARCH-06: The release chain is drawn as strictly linear (§2 diagram, lines 54–57).** The real dependencies run from A only:
   - REQ-002 AC-3 needs A's diff-only result (REQ-001 AC-9);
   - REQ-003 AC-6 needs A's SBOM fix (REQ-001 AC-6).

   B, C and D don't depend on each other. A linear chain brings back the reason Option A was rejected, "one stuck item would hold back" the rest (§3:125). Draw B, C and D as each depending on A only, and give each requirement a "Depends on" line.

7. **ARCH-07: Rules 6–8 break rule 1 themselves.** Each one's "Enforced by" names guards for only some of its practices (§2:94, 104, 117). Nothing names how the AI-features standard, provenance, the incident practice, resilience, the watch period, the operational readiness review, SAST/DAST, platform drift or the measures are enforced. Many of their criteria give "Review" as the proof (REQ-002 AC-2 and AC-4; REQ-003 AC-7; REQ-004 AC-5). Give each practice its guard ID or `review`, in the format ARCH-02 decides.

8. **ARCH-08: One ADR for 34 practices is the wrong scope.**
   - Rules 6–8 are task lists of 7, 8 and 12 items, not decisions.
   - D4–D6, which only Releases B and C need, are still open (§13:201–203). `decisions-and-reviews.md:10` says every owner question is answered before building starts, so as written Release A can't start.
   - Rule 6 already assumes D4 option (a) (§2:86, §4:138).

   Keep ADR-0001 for rules 1–5 and 9–10, plus the release roadmap. Give each of Releases B, C and D its own ADR, written when it starts, with REQ-002 to REQ-004 re-drafted then. This also limits how many amendments each ADR can collect (`decisions-and-reviews.md:29`).

9. **ARCH-09: The trace (§11) is too coarse, and nothing enforces it in this repository.**
   - §11:179 maps rules 1–5 together to AC-1…AC-9.
   - The docs guard checks only that each rule has a row (`docs.test.mjs:195`).
   - The selftest never runs that guard on this repository's own `docs/adr` (only the link check, `selftest.sh:49`).
   - Several criteria bundle practices: REQ-004 AC-9 (BP-17 and BP-23) and AC-10 (BP-27 and BP-34), and REQ-003 AC-2 and AC-3 cover four or five items each. One failing part leaves a whole criterion Unproven.

   Fix: one row per rule; one practice per criterion; and a selftest step that runs the trace check on `docs/`.

10. **ARCH-10: BP-23 is in two releases.** "Current standards" sits in rule 8 and REQ-004 AC-9, but REQ-001 AC-2 already moves to OWASP Top 10:2025 and ASVS 5.0. Keep it in A only.

11. **ARCH-11: §8 measures DORA in the wrong release.** §8 says "After Release C, projects report DORA's five measures from data", but measures computed by script are BP-34, which is in Release D (REQ-004 AC-10).

12. **ARCH-12: No rule states its exit cost.** §9 gives costs but not how to back out. Examples are the minimum package age (D1), exact pins, the 92-day drill and the sandbox deny list. For each rule, say how a project opts out (an exception with an expiry) and how the playbook would retire the guard (removing a sync file shows as `missing`, `playbook-versions.md:35`).

## C. Nice to have

13. **ARCH-13: Vendor names in the criteria.** REQ-001 AC-6 names Dependabot. `dependabot` and `github` are in `VENDORS` (`validate.py:26`), so this text belongs in the CI adapter. Say in each criterion where the text will live.

14. **ARCH-14: Release A also carries other work.** `## Unreleased` already holds the adr-review work (`CHANGELOG.md:5–13`), so Release A ships it too. Say so in §10 so the release PR's scope is honest.

## D. What's good and should stay

- **Release A first** ("make it true"), before any new rule (§3 option C).
- Rule 10, every guard is broken once on purpose, and rule 9, batched releases. Both match `AGENTS.md`.
- Mapping the 34 practices exactly once, and the "What has to stay true" list.
- The threat table (§4), with its supply-chain row for the `.skill` files.
- The check by hand in the last phase (§10:173), which keeps Implemented separate from Verified.
- D1–D3 recorded with dates.

## E. Claims in the ADR that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| Rule 9 is enforced by the selftest's changelog check, "upgrades a project scaffolded from the previous release" (§2:118, §11:183) | The changelog check only checks the order of the headings. Nothing automates the upgrade from the previous release | `selftest.sh:16–21`; the only drift run is the adopt check, `:92` |
| Rule 1's `(stack: <name>)` escape (§2:64) | It fails the vendor regex for the default stack's name | `validate.py:26`, `:186–189` |
| "Each AI adapter ships" a config (§2:86, §4) | AI adapters ship no files to projects | `scaffold.mjs:47`; `find adapters/ai` |
| "Rolling back a release means a project stays on the previous version" (§6:147) | True only before `--apply`. Drift has no downgrade status | `playbook-versions.md:27–35` |
| D2: guards "default to pass", so no work by hand (§13:199) | The check script and the risk register are seed files | `files.json` (`package.json`, `docs/security/risk-register.md`: seed) |
