# Security review, round 2: ADR-0001 draft v2 and REQ-001 to REQ-004

**Verdict: go, with conditions.** The revision takes on almost every round-1 finding, and the deferrals to ADR-0002 are sound. One round-1 finding stays open (SEC-01, on two specific points). The revision also opens four new blocking gaps. Each one gives the agent a cheap way to switch a new gate off or route around it: lowering an opt-in, mapping a guard to `null`, moving a registry or lockfile source, and pushing after the owner has approved. Each fix is a small design change plus a fixture test.

## Round-1 findings

| ID | Status | Note |
|---|---|---|
| SEC-01 | **Still open** (I accept that it's the owner's decision under D9) | Rule 11 (ADR:138-144) lists control files, but not the project config (`tests/playbook.config.mjs`, seed: `files.json:149-152`). That file holds every opt-in key, the quarantine list and the RLS allowlist. The rule also never says the ruleset must require code-owner review. **Closes when** the config (and `.npmrc`/`pip.conf`, `.github/CODEOWNERS`, `.playbook.json`) are named control files, and SEC-R2-01 and SEC-R2-04 are met. The D2 conflict for existing projects is real, so D9 is right as an owner decision. |
| SEC-02 | Closed | The identity, approval and secret checklist is now in Release A (ADR:141), with a hand check in §10 (ADR:233). That hand check alone is too weak: see SEC-R2-04. |
| SEC-03 | Closed, **if D7 = (a)** | The gate runs in `pick`, which checks out `main` (`templates/github/workflows/release.yml:57-59`). It reads `origin/main`, treats *Verify* and *Mitigated* as open, fails closed, and has all five fixtures (ADR:123-131, AC-16). If the owner picks D7 (b), the opt-in is an agent-writable key, the fail-open default comes back, and this reopens. |
| SEC-04 | Closed | The split is done, and installs in synced workflows must be locked (ADR:116-122). New gaps in the split: SEC-R2-03. |
| SEC-05 | Closed | The rows are added (ADR:174-179). Remaining gaps: SEC-R2-05. |
| SEC-06 | Closed (I agree with the deferral) | Carried to REQ-002 P-1 and Q-1. Rule 11 covers the meantime. |
| SEC-07 | Closed (I agree with the deferral) | REQ-002 P-8. Release A doesn't change how the `.skill` files are published. |
| SEC-08 | Closed (I agree with the deferral) | REQ-002 P-7 lands before P-8's `id-token: write`. Release's full self-test limits the harm in the meantime. |
| SEC-09 | Closed | Rules 6 and 10 (ADR:106, ADR:134). The allowlist sits in the agent-writable config: SEC-R2-01. |
| SEC-10 | Closed (I agree with the deferral) | REQ-002 P-3 carries all four parts. |
| SEC-11 | Closed | ADR:128, AC-16. |
| SEC-12 | Closed | W-3 and AC-2 (REQ-001:19,49). |
| SEC-E1 | Closed | §4's first paragraph (ADR:168). |
| SEC-E2 | Closed | §4 now names the registry host, the dump password and the key. REQ-001 SEC-2. |
| SEC-E3 | Closed | Rule 14 (ADR:147). |
| SEC-E4 | Closed | REQ-002 P-8: the check is a manual step for the owner. |
| SEC-E5 | Closed | ADR:141, REQ-002 P-1. |

## A. Blocking (new)

1. **SEC-R2-01: The agent can opt a project out of every new gate by editing one seed file.**
   - Rule 3 (ADR:82) puts every switch in the project config: `migrationGuardsFrom`, `dependencyGuard`, `productionData`, `controlFiles`, and the quarantine list.
   - The exit-cost table names "leaving X unset" as the way to opt out (ADR:218-223). Nothing tells "never opted in" apart from "opted out by the agent".
   - The rule can switch itself off: removing `controlFiles` turns `guard:control-files` back into a warning (ADR:144, REQ-001:71).
   - Raising `migrationGuardsFrom` to 999 looks opted in but checks nothing.
   - On existing projects under D9 (a), no approval stands in the way.

   **Condition:**
   - The project config is a named control file.
   - A new ratchet, `guard:opt-in`, compares the config with the PR's base. It fails when a key is removed, a boolean goes from true to false, or `migrationGuardsFrom` goes up. The fix is a separate PR whose summary names the change.
   - The no-secrets job summary lists every opt-in key that changed.

   **Test:** base-vs-head fixtures for each case: `dependencyGuard` removed, `controlFiles` from true to false, `migrationGuardsFrom` from 2 to 999. Each one fails.

2. **SEC-R2-02: The guard registry can say "enforced" when it isn't.**
   - Rule 1 allows `null` with any reason (ADR:76).
   - `validate.py` only checks that the mapped file is `sync` (ADR:79). So `guard:rls → tests/baseline.test.mjs` passes even if no RLS test exists there.
   - `guard:secrets → null, "n/a"` brings back W-3 (the secret guard missing from two stacks) without anyone noticing.

   **Condition:**
   - The mapped file must contain a test whose name starts with the guard ID.
   - `null` is allowed only for a fixed list of reasons per guard (for example, `no database` for the database guards).
   - `guard:secrets`, `guard:workflows`, `guard:control-files`, `guard:risk-register` and `guard:dependencies` can never be `null`.

   **Test:** `validate.py` fixtures fail for an ID mapped to a file without that test name, for `guard:secrets: null`, and for a reason outside the list.

3. **SEC-R2-03: Ways around the split dependency guard.**
   - The offline guard checks package specifiers (ADR:117), not the lockfile's `resolved` URL. A lockfile that resolves to an attacker's tarball, with a matching hash, passes.
   - The age job reads "the registry" (ADR:118). A project `.npmrc` or `pip.conf` (agent-writable, and not a control file) can point it at a mirror that reports old publish dates.
   - Nothing says the age job is part of a required status. "Protect main" requires only `check` (`new-project.md:50`), so a red age job can still be merged.
   - The age job is missing from the opt-in table (REQ-001:60-73). It is undecided whether it fails existing projects (against D2) or never runs.

   **Condition:**
   - Every `resolved` host must be the fixed registry host.
   - The age job ignores project registry settings.
   - Its result is a required status, or it runs inside `check`.
   - Its opt-in row is `dependencyGuard`.

   **Test:** fixtures for a lockfile entry resolved to another host, an `.npmrc` registry override, and a required-status assertion in `guard:workflows`.

4. **SEC-R2-04: The required approval can be used up by a later push.**
   - Rule 11 requires "one approval that identity can't give" (ADR:141). It doesn't require code-owner review, or that approval covers the latest push.
   - Today's ruleset has neither (`new-project.md:50`), and CODEOWNERS only applies with the Advanced profile (`templates/github/CODEOWNERS:1`).
   - So the owner approves, the agent pushes a control-file change, and the PR merges on the stale approval.
   - The hand check, "refused a merge" with no approval at all (ADR:144), passes anyway.

   **Condition:** the `new-project` checklist and AC-20 require all three ruleset settings: require review from Code Owners, dismiss stale approvals, and require approval of the most recent push.

   **Test:** add a step to the hand check. The owner approves, the agent pushes one commit, and the agent's merge is refused. Date it in §16.

## B. Should fix (new)

5. **SEC-R2-05: Threat-model rows are missing** (ADR:170-179).
   - The project config and opt-in keys (asset): see SEC-R2-01.
   - D8's `rollback` input (entry point).
   - Registry answers to the age job (trust boundary).
   - CODEOWNERS itself.
   - The "gates themselves" row should say that on existing projects the required approval doesn't exist until the owner acts (D9 (a)).

6. **SEC-R2-06: An *Accepted* High can carry any expiry.**
   - The agent can write *Accepted* with an expiry in 2099 (ADR:125).
   - Baseline rule 27 says approvals are never a file the agent writes.

   **Condition:** acceptance needs an accepted-on date and an expiry no more than 90 days after it. The gate fails past that. **Fixture:** a High accepted for 400 days.

7. **SEC-R2-07: D8 (a) skips the gate for any ancestor of the last tag** (ADR:278). That includes commits from before v2.5, and commits behind a fixed Critical.

   **Condition:** allow only previously tagged releases, and keep blocking an open Critical. The SEV1 case D8 cites is a High.

## C. Nice to have (new)

8. **SEC-R2-08: D9 (a) records the code-host gap in the register, but doesn't say at what severity.**
   - Recorded as High with D7 (a), the first Release after the upgrade blocks. That is a hand step, against D2.
   - Recorded as Medium, it never blocks.

   State which one is intended in D9.

**Sources read this session:** ADR-0001 draft v2; REQ-001 and REQ-002; `round1-security.md`; `round1-resolution.md`; `adapters/stack/cloudflare-supabase/` (`files.json`, `skills/new-project.md`, `templates/github/CODEOWNERS`, `templates/github/workflows/release.yml`, `templates/tests/playbook.config.mjs`).
