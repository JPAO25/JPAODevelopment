# Security review of ADR-0005 (origin/main, `4c149db`)

## Verdict — go, with conditions

The local preview and explicit readiness gaps are sound. Three boundaries need enforceable rules before implementation. This is a design review. All tests below are proposed.

## A. Blocking issues

1. **SEC-01 — Who authorizes a change?** ADR §§2.5–8 and 5 store decisions in the target. REQ-005 lines 35–37 leave their authority unclear. Baseline rule 27 (`core/security/security-baseline.md:66`) requires approvals outside untrusted writers' reach. **Condition** — Use an owner-controlled confirmation channel or protected review bound to target identity, input revision or snapshot, version and exact plan. The target records a reference. Require independent confirmation of exceptions and manual proof. Test that edited records, replayed approvals and changed inputs cannot authorize writes, lower a minimum or establish readiness.
2. **SEC-02 — What code runs with whose credentials?** ADR §4 forbids project execution during discovery. §2.6 composes existing checks. The current launcher runs target scripts (`adapters/stack/python-service/new-project.sh:10–14`). **Condition** — Keep the trusted baseline independent. Show project commands separately and require explicit authorization before running them in isolation from host credentials. Pin CI actions, keep PR jobs read-only and secret-free, and run mandatory guards independently (`adapters/ci/github-actions/ci-and-cost.md:7–14`, `core/process/playbook-versions.md:21`). Test that a marker script stays idle during baseline installation, that approved checks receive no synthetic host token and that omitting a guard cannot pass.
3. **SEC-03 — Where may the adapter connect?** ADR §4 and REQ-005 line 36 name a host. Baseline rules 9 and 34 require HTTPS, redirect checks and prior supplier review (`core/security/security-baseline.md:26,83`). **Condition** — Assess and obtain approval for new suppliers before contact. Allow only the approved HTTPS origin and repository, refuse redirects, and keep credentials out of reports. Simulate a redirect and a changed destination. Assert zero follow-up requests and unverified status.

## B. Should fix

**SEC-04 — Establish trust before execution.** ADR §4 requires trusted metadata. The current release publishes skill archives (`.github/workflows/release.yml:63–69`). Specify an independently obtained digest or trusted signing key checked before unpacking or executing. Normalize paths and enforce containment without following links during reads and writes. Test a replaced bundle with matching adjacent metadata, aliased paths and a link change after preview. Expect no execution or out-of-scope access (baseline rules 25–26).

## C. Residual risk and follow-up

Track SEC-01 through SEC-04 against the build phases until tests supply evidence. Record implementation findings in the risk register under baseline rules 18 and 23–24. No database, public web endpoint, production data or autonomous service is introduced here.

## D. What should stay

Keep discovery offline by default, minimize retained evidence, preserve stronger protections, read settings back and require separate rollback approval. Preserve owner-only T3 decisions (`core/process/roles-and-go-aheads.md:36`).

## E. Claims checked against code

No contradictory implementation claim found. The assessment correctly separates existing stack launchers from proposed behavior.
