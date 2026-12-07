# Security review: ADR-0001 and REQ-001 to REQ-004 (branch `adr-0001-sdlc-practices`, commit `d5f0e0b`)

## Verdict: go, with conditions
The direction is right: make existing claims true first, put data safety before new rules, and turn prose into guards. But as written, most of the new security gates read files that the coding agent can write. The one control that would limit the agent comes a release later, and it can't give "no merge" on its own. Four gaps block: self-approval through agent-writable control files (SEC-01), the agent's permissions waiting until Release B (SEC-02), ways around the risk-register gate (SEC-03), and a dependency guard that can't check what it claims without a network design (SEC-04). Each fix is a design change plus a fixture test. None needs a new release.

## A. Blocking issues

1. **SEC-01: The gates read files the agent writes, against baseline rule 27 (§2 rules 3–6).** Rule 27 says approvals are "never a file an agent or a pull request can write" (`core/security/security-baseline.md:66`). The new gates trust these files:
   - the register's Status, Severity and Expires columns (an agent sets a High to *Accepted*);
   - the tech-stack row that admits a dependency;
   - the quarantine list;
   - the `-- contract:` migration header;
   - the restore-drill date;
   - `docs/flags.md`, the sandbox config and the PR body.

   The agent can also rewrite the guard and its fixture in the same PR. `core/security/security-baseline.md:100` and `core/validation.md:86` say to fix false positives in the test's own pattern or allowlist. CODEOWNERS is "Advanced profile" only (`adapters/stack/*/templates/github/CODEOWNERS:1`). With a solo owner, it adds nothing beyond the owner's merge.
   **Condition:** add a design rule and a guard for "control files". Every stack lists its control paths: guards and tests, `.github/`, the risk register, the quarantine list, the sandbox config, tech-stack, `db/`, `docs/flags.md` and drill records. On **every** profile, CODEOWNERS covers those paths. The "Protect main" ruleset requires code-owner review for them, from an identity other than the PR's author (see SEC-02). A no-secrets CI job writes the control files a PR changes into the job summary. **Test:** a guard fails when a listed control path is missing from CODEOWNERS. Break it once by deleting the risk-register line.

2. **SEC-02: The agent's permissions arrive a release too late, and "no merge" can't come from a config (§2 rule 6, §4 row 3, §10).**
   - §4 says rules 3, 4 and 6 "close the review's P0 security gaps" (ADR:132), but rule 6 is Release B (ADR:170). Release A's gates are all open to SEC-01 until then.
   - REQ-002 AC-1 puts "no merge" in the agent's sandbox config. Today "Protect main" requires only "a PR and the status `check`" (`adapters/stack/cloudflare-supabase/skills/new-project.md:50`), with no approval. So any identity with write access can merge a green PR, whatever the agent's config says.
   - The hand check that the sandbox blocks a T3 command waits until "Last" (ADR:173).

   **Condition:** add a Release A item that needs no new tooling:
   - the agent works under its own identity, never the owner's;
   - "Protect main" requires one approval that the agent's identity can't give or bypass;
   - the agent's environment holds no production, bot-key or `publish` secrets.

   Put it in each stack's `new-project` checklist and in the risk register as R-nn until it is verified. **Test:** a hand check in Release A, dated in §16: the agent's identity tries to merge a green PR and is refused. The sandbox config file can stay in Release B.

3. **SEC-03: Ways around the risk-register gate (§2 rule 4, REQ-001 AC-7).**
   - **Status laundering.** The register has *Mitigated* and *Verify* statuses (`adapters/stack/cloudflare-supabase/templates/docs/security/risk-register.md:11`). "Open Critical or High" passes once the agent sets a High to *Verify*.
   - **Severity downgrade.** The agent can lower a High to Medium in the same PR.
   - **Old commit.** Release can promote any older commit on `main` (`templates/github/workflows/release.yml:20-21,69-71`). If the gate reads the register at that commit, it misses findings recorded after it.
   - **Fail-open default.** D2 makes every new guard "default to pass on existing projects" (ADR:199). A register the guard can't parse then turns the Release gate off without telling anyone.

   **Condition:**
   - The gate runs in the `pick` job, which holds no secrets. Don't run it in `publish`, where the bot token sits in `.git/config` (`release.yml:134-138`).
   - It reads `origin/main:docs/security/risk-register.md`.
   - It blocks any Critical or High whose status isn't *Fixed*, *Fixed (verified)*, or *Accepted* (High only) with an expiry that hasn't passed.
   - A parse error fails the gate, and it never defaults to pass.
   - The existing table format is parsed as it stands, so D2 still holds.

   **Tests:** fixtures for a High set to *Verify*, a High accepted past expiry, a Critical set to *Accepted*, a malformed row, and a released commit older than the row. Each one fails the gate.

4. **SEC-04: The dependency guard can't prove "existing" or "minimum age" offline (§2 rule 4, REQ-001 AC-6).**
   - The check runs offline (`package.json` "check", `new-project.sh:15`). An offline guard can only trust an agent-written row or date.
   - The design doesn't cover transitive dependencies, non-registry specifiers (`git+`, `http:`, `file:`, `npm:` aliases), or installs inside CI. The smoke job runs `npm install --no-save … playwright@…` with no lockfile (`templates/github/workflows/smoke.yml:41`, `release.yml:104`), in a job that later gets the Access secrets (`release.yml:107-109`).
   - The Python stack has no lockfile or hashes (`python-service/templates/pyproject.toml:6`).
   - §4's "Release A adds no new secrets or hosts" is false if the guard queries a registry.

   **Condition:** split the guard into two parts.
   - **Offline guard:** exact versions; a lockfile with integrity hashes covering every entry, transitive ones included; no non-registry specifiers; Python installs with `--require-hashes`; the workflows guard fails on `npm install`, `npx` or `pip install` without a lockfile or hashes.
   - **CI-only job:** reads the publish time from the registry for every lockfile entry that's new against the base. It fails closed on a network error, and the registry host is added to §4.

   **Tests:** a fixture for each bad specifier, a transitive entry younger than D1's minimum, and an unlocked workflow install.

## B. Should fix

5. **SEC-05: The threat model is incomplete (§4).**
   - **Assets missing:** the bot App's private key (`release.yml:128-133`), the health and staging tokens, the agent's own credentials, the workflows, and the guard suite.
   - **Entry point missing:** untrusted content steering the agent. That includes issues, fetched pages, package READMEs, and a diff aimed at the diff-only reviewer. ADR:132 lists ASI02–ASI04 but not goal hijack, ASI01.
   - Row 4's mitigation has no test.

   **Condition:** add these rows, each with a mitigation and a named test.

6. **SEC-06: The sandbox config can't be checked as specified (REQ-002 AC-1).**
   - A config inside the project repo can be edited by the agent it limits (SEC-01).
   - The generic adapter has no platform to ship a config for (`adapters/ai/generic/README.md`). So "each AI adapter ships" can't be met.
   - D4 is still undecided (ADR:201), yet the requirement assumes option (a).

   **Condition:** decide D4. The guard checks both the deny rules and that the config path is a control file. The generic adapter states that code-host controls (SEC-02) apply instead.

7. **SEC-07: The `.skill` supply chain (§4 row 4, REQ-002 AC-8).**
   - One job with `contents: write` runs the self-test, the packaging and the publish (`.github/workflows/release.yml:80-81,106-124`).
   - Release assets get no checksum and no attestation, and any identity with write access to the repository can replace them.
   - Skills are installed by uploading files by hand (`adapters/ai/claude/README.md:12`). So "the AI adapters verify it before installing" has no installer to run the check in.

   **Condition:**
   - A read-only build job produces `dist/` and SHA-256 sums.
   - A publish job holds `contents: write`, `id-token: write` and `attestations: write`, and attests those digests.
   - Turn on immutable releases.
   - The Claude adapter documents a verify step the owner runs before adding the skills.

   **Test:** the self-test asserts that the build job has no write permission.

8. **SEC-08: The playbook's own workflows are unguarded.**
   - REQ-002 AC-7 targets the projects' `workflows.test`. No step in `scripts/selftest.sh` or `scripts/validate.py` checks `.github/workflows/` (grep: no hits).
   - Provenance (SEC-07) will add `id-token: write` to the playbook's own release workflow.
   - `check.yml:39` runs the PR's own `scripts/check-scope.sh`, which the PR can edit to print "quick". Release re-runs the full self-test, so the damage is a red `main`, not a bad release.

   **Condition:** run the stack's workflow rules over `.github/workflows/` in the self-test. When `check-scope.sh` itself changes, compute the scope with the base's copy.

9. **SEC-09: The quarantine and row-level-security guards can be gamed (REQ-001 AC-4, AC-8).**
   - A failing security guard can be quarantined to get a green check.
   - "A `create table` without RLS in the same file" passes a later `alter table … disable row level security` or a `create policy … using (true)`. Baseline rule 3 requires "no policies" (`security-baseline.md:13`).

   **Condition:** security and workflow guard tests can't be quarantined. The RLS guard fails on `disable row level security`, `no force row level security`, and any policy that isn't on an allowlist. Add fixtures.

10. **SEC-10: The PR-body job is self-attested (REQ-002 AC-3).**
    - The agent writes its own "diff-only result".
    - `check.yml:14` doesn't trigger on `edited`, so the body can change after the check passes.

    **Condition:**
    - Read the body through `env` or the API, never a `${{ }}` expression inside `run:`.
    - Add the `edited` trigger.
    - Derive the review tier from the paths that changed, not from the tier the body claims.
    - Treat the body as an attestation, not as proof.

## C. Nice to have

11. **SEC-11: The project Release template fails AC-7.** The `pick` job checks out without `persist-credentials: false` (`templates/github/workflows/release.yml:57-60`). Fix it in the same PR as AC-7.
12. **SEC-12: Wrong rule reference.** Baseline rule 13 names "`baseline.test.mjs` rule 4" (`security-baseline.md:43`), but the secret guard is the test labelled "rule 13" (`baseline.test.mjs:87`). Rule 4 there is the per-address limit (`:65`). Add it to the rule-2 claim fixes.

## D. What's good and should stay
- **No third-party code in the scaffolds or self-test.** Templates declare no dependencies (`package.json`, `pyproject.toml:6`), so the Release job runs no outside code. Keep it that way, or do SEC-07 first.
- **Release start checks.** Release refuses unless the owner started it, from `main`, with the confirm word typed. Credentials aren't persisted in `check.yml` or `release.yml`. Write access is granted only to the job that needs it.
- **Existing workflow guards.** The guard against `pull_request_target` (`workflows.test.mjs:52`) and the `--ignore-scripts` flag on browser installs both stay.
- **Actions can't approve PRs.** Actions are not allowed to create or approve pull requests (`new-project.md:51`).
- **Rule 10.** Breaking each guard on purpose once is the right defence against guards that pass vacuously.
- **Option C's order.** Fixing false claims and adding a way back for data before adding new rules is the right order.

## E. Claims in the design that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| "Rules 3, 4 and 6 close the review's P0 security gaps" (§4) | Rule 6 ships a release after A, and A's gates are open to the agent until then | ADR:132, ADR:170; SEC-01, SEC-02 |
| "Release A adds no new secrets or hosts" (§4) | Proving "existing" and "minimum age" needs a registry host | `package.json` check is offline; SEC-04 |
| Rule 10 is enforced by validation.md's "Writing a new guard test" (§2) | That section requires a bad and a good input. Breaking the guard on purpose is in "Mutate once" | `core/validation.md:77`, `:79-86` |
| "The AI adapters verify [provenance] before installing" (REQ-002 AC-8) | Installation is a manual upload, with no adapter step | `adapters/ai/claude/README.md:12` |
| "No merge" as part of the sandbox config (REQ-002 AC-1) | Merging is controlled by the code host. "Protect main" requires no approval | `cloudflare-supabase/skills/new-project.md:50` |
