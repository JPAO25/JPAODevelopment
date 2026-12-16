# Database review of ADR-0005 (origin/main, 4c149db)

## Verdict — go, with conditions

The design needs no new database or privileged function. Two gaps need decisions in the record and proof contracts before implementation. Evidence below refers to the reviewed revision. Template paths are relative to `adapters/stack/cloudflare-supabase/templates/`.

## A. Blocking issues

**DB-01 — Upgrade readers before changing the project record (§2 rules 1, 4, 8).** The assessment proposes one extended record (line 78). The closed schema requires three named adapters (`schemas/project.schema.json:34–56,168`), and `tests/playbook.test.mjs:23–29` enforces them. Omitting adapters can cause drift to insert defaults (`scripts/playbook-drift.mjs:49–54,149–155`). In a local probe, adding `components: []` to an opted-in record triggered an unknown-key error (`scripts/playbook-guards.mjs:15,35–39`).

**Condition.** Define a versioned transition that distinguishes legacy records from unknown, absent and multiple providers. Upgrade validators, guards and drift together before writing new fields. Refuse unsupported formats before mutation. Extend AC-1/7/13 to round-trip blank, mixed and last-release records twice through the actual readers. Require no invented adapters, one active profile, unchanged bases, pending work, opt-ins and exceptions, and no second diff.

**DB-02 — Scope migration proof to the exact change and destination (§2 rules 4, 7).** The matrix requires proof even at Foundation (`docs/research/2026-12-16-project-independent-initialization.md:27`). Matching environments can both lack a migration (`skills/apply-migration/SKILL.md:12–14,36–45,53`). “Current” needs a testable meaning for manual and automated evidence.

**Condition.** Require proof per control, component, target environment and reviewed migration content under the applicable policy. Preserve repository comparison, grants and behaviour checks where applicable. Initialization never applies a migration or confers release authority (`skills/apply-migration/SKILL.md:10–23`). In AC-7/11, block readiness for matching but behind databases, changed migration content and proof from another component or environment. Assert zero migration calls during initialization.

## B. Should fix

**DB-03 — Validate actual expiry dates and scope (§2 rule 7).** The schema accepts date-shaped strings and has no scope field (`schemas/project.schema.json:108–139`). The probe above used an exception expiring `2027-02-31` on `2027-01-10`. The guard reported only the unknown key. The companion check also compares strings (`tests/playbook.test.mjs:33–45`). In AC-11 reject impossible dates, test the day after expiry and ensure one component's exception cannot waive another's obligation. Require review of ambiguous legacy scope.

## C. Nice to have

None.

## D. Keep

Preserve a single selected profile, independent installation and release results, and the unchanged migration cutoff rule (`scripts/playbook-guards.mjs:63–70`).

## E. Claims checked

The assessment correctly identifies the single-adapter constraint. The ADR labels its proofs as future work. No contrary implementation claim found.
