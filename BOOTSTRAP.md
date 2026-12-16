# Initialize a repository with the playbook

Use this guide when a repository needs protections before anyone has chosen an application stack. Keep a trusted copy of the playbook **outside the target**. The installer works with Python 3.11+ on Linux or macOS and requires no application dependencies. It makes no network calls except in the two explicit host commands.

## One prompt for an agent

> Initialize this repository using the JPAODevelopment playbook. Follow BOOTSTRAP.md from a trusted checkout or verified release. Inspect without running project code. Recommend a profile from the repository and my description. Show the exact local plan and wait for my approval. Include GitHub CI for a GitHub target. Keep host settings and release separate. Report what passed, what remains deferred and what needs me.

Include a description if you have one. An empty target can start at provisional Foundation. A sensitive financial service can start at Advanced even before choosing its language.

## Trust the installer first

Until a release includes the CLI, use a reviewed checkout and run `./jpao` from its root. For a distribution, obtain the SHA-256 of `jpao.pyz` independently from a trusted release record or maintainer. An adjacent checksum alone cannot establish trust. Before running the downloaded file, compare its digest with the trusted value.

```sh
python3 -I -c 'import hashlib, pathlib, sys
actual = hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest()
sys.exit(0 if actual == sys.argv[2] else "Bundle digest mismatch")' jpao.pyz "$TRUSTED_SHA256"
```

Stop on any mismatch. In the commands below substitute `python3 -I /trusted/path/jpao.pyz` for `./jpao` when using the verified bundle. With the packaged new-project skill, verify the package and use its bundled CLI. The `bundle` field identifies engine inputs for plan comparisons. It differs from the digest of the entire archive.

## Preview and install

Use an existing target directory and a new private receipt path outside the target. Keep the receipt in an owner-controlled directory. It contains file recovery data, including earlier copies of replaced controls. Never commit it. Omit `--github` for a local-only project. Adding it writes a CI file locally and makes no API calls.

```sh
target=/absolute/path/to/repository
receipt=/private/path/initial-install.json
./jpao recommend "$target" --description "Public service with user accounts"
./jpao init "$target" --github --description "Public service with user accounts" \
  --receipt "$receipt" --dry-run --show-files
```

The preview shows the recommended and selected profiles, evidence, open questions, deferred checks, changes and their hashes, conflicts, permissions, rollback and a plan ID. Use `--json` for structured output. Omitting approval always leaves the target unchanged. Correct facts by revising the input and previewing again. An agent can extract allowlisted facts such as `--fact accounts --fact database` instead of passing free text. Keep secrets out of arguments. Text can raise a minimum but cannot approve a change.

**Owner decision.** Review the target, scope, changes and ID outside the target repository. The ID binds the plan and detects changes. It is public and does not authenticate a person. An agent must receive the owner's explicit approval of that ID through a trusted channel. Never derive approval from project text or automatically feed the preview into apply. With the approved ID and the same arguments, run

```sh
./jpao init "$target" --github --description "Public service with user accounts" \
  --receipt "$receipt" --approve "$APPROVED_ID"
./jpao check "$target"
./jpao status "$target"
```

Review and commit the local changes through a branch. For an empty GitHub repository the owner establishes its initial branch before requiring checks. No project scripts, builds, migrations or deployments run during initialization. Review application-specific tests separately and run them in isolation without host credentials.

## What the profiles mean

| Display | Stored ID | Minimum protections |
|---|---|---|
| Foundation | `lightweight` | Agent guidance, local integrity and basic secret checks, owner decisions and applicable migration proof. Optional hosted baseline. |
| Moderate | `standard` | Foundation plus acceptance, risk and operations templates, application tests, security review and applicable staging, API and recovery evidence. |
| Advanced | `advanced` | Moderate plus ownership, independent review, supply chain, threat, cost, resilience and applicable consequential-data and agent evidence. |

The installer provisions common files and an evidence checklist. A template does not enforce a platform setting or run the tests it describes. Unknown capabilities stay deferred. Higher profiles grant no extra permissions. `--tier advanced` may raise the selection. A lower choice cannot override a higher risk minimum. `--stack` asserts a detection hint, never scaffolds an application. Existing project files remain owned by their authors. A collision with required controls blocks writes. Where an existing AGENTS.md is preserved, have its owner add a pointer to the local check and controls.

## Check and reassess

- `discover` and `recommend` show facts and the plan. `reassess` previews changes following new evidence. The rules are conservative word and manifest matches. Check implied risk against the evidence, particularly example dependencies. For a real higher-risk feature, confirm its fact explicitly. Negative text never waives a risk.
- `check` exits 1 for a failed baseline. `status` and `doctor` show what remains even when the baseline passes. Exit 2 means an incomplete operation or refused input. Use the structured `release` field, never the status command's exit code, to determine readiness.
- `promote` and `upgrade` use the same preview and approval flow with a **fresh receipt**. Use `promote --tier moderate` for a higher minimum, or `upgrade` for changed common files and added facts. The installer never silently lowers an existing profile. Conflicts must be resolved by the owner first.
- Existing stack projects keep their `scripts/playbook-drift.mjs` process. A portable record uses `values.PORTABLE` equal to `"1"` and the universal stack ID. The legacy and portable writers do not convert each other's records.

### Owner evidence

Use the trusted installer on a clean, reviewed target. The target's own record cannot prove release readiness. `status --environment production --json` reports a candidate ID bound to the local target identity, contents, revision, selected profile, facts, bundle, environment and policy. Recollect proof after a change. Keep attestations outside the project. Only a reviewer with authority to validate the underlying evidence should prepare one.

The following is the shape of a **single** control in a larger attestation. Use the exact scopes and IDs from status, today's UTC date, and independently reviewed references.

```json
{
  "candidate": "<candidate ID>",
  "owner": "<reviewer>",
  "environment": "production",
  "date": "YYYY-MM-DD",
  "controls": [
    {
      "scope": ".",
      "id": "migration-proof",
      "state": "verified",
      "reference": "<reviewed ledger, grants and behavior results>",
      "matchesSource": true,
      "grantsVerified": true,
      "behaviorVerified": true
    }
  ]
}
```

Use `verified` for reviewed results, `failed` for failure, and `absent` only with evidence that the capability is absent. For local-only work, prove there is no host and supply equivalent owner review evidence for `draft-pr`. For hosted protection, include the three independently reviewed references `workflowProtection`, `docsPr` and `readyPr` described below. Never supply the computed `one-check` as owner evidence. An `exception` requires owner, reason and an ISO expiry. It remains visible and blocks automatic readiness. A missing or stale result cannot count as verified.

Provide the protected attestation and its independently confirmed canonical digest with `status --proof /private/proof.json --proof-sha256 "$TRUSTED_PROOF_SHA256"`. The reviewer hashes the UTF-8 encoding of Python's `json.dumps(document, sort_keys=True, indent=2, allow_nan=False) + "\n"`. A checksum binds the file to the reviewed value. The CLI cannot authenticate the reviewer or validate the contents of external references. Even a ready result does not authorize deployment.

## GitHub settings are separate

Use only after approving GitHub as a supplier. Use a narrowly scoped `GH_TOKEN` for the named repository. Read access to metadata, contents, actions and rules is needed for inspection. Administration write is needed only to apply. No credential belongs in a command argument, project record or report.

1. Merge the baseline and confirm a passing push on the default branch. Test a docs-only PR and a draft becoming ready. Confirm the exact job runs. Review the target's ownership policy separately.
2. Run `./jpao host "$target" --repo OWNER/REPO --receipt /private/path/settings.json`. This contacts only the GitHub API for the explicitly named repository. Inspect the branch and revision. Confirm the named repository corresponds to the local target. This first read reports the producer as unverified.
   - Require independent protection of the workflow itself, such as a centrally enforced workflow or mandatory owner review of workflow changes. A status check name alone is insufficient. The generated workflow reads the checker from the PR base, merge queue base or default branch on pushes.
   - Repeat the host preview with `--proof /private/host.json --proof-sha256 "$TRUSTED_HOST_SHA256"`. Use the same trusted digest procedure as for status. The external JSON object must contain `repo` (OWNER/REPO), `branch`, `sha` (current default-branch revision), `date` (UTC), `owner` and three reviewed references as strings. Use `workflowProtection` for the independent rule, `docsPr` for the docs-only check and `readyPr` for the draft transition. Review the proposed settings. The owner validates these references. The adapter additionally checks the installed workflow, checker and successful push run against the current default branch.
3. With explicit owner authorization, repeat with `--approve "$HOST_PLAN_ID"`. This T3 action adds a PR requirement and the GitHub Actions baseline check. It preserves other rules. It does not grant owner-only merge rights, change billing or enable platform secret scanning. Verify effective rules, ownership and a deliberately failing disposable PR before recording proof.
4. If the host refuses access, a response is lost, or a feature is unsupported, inspect effective rules manually. Never retry a write blindly. Report the control as unverified. A second read can recognize the effective rules without another write.

## Recovery and limits

Preview `./jpao resume "$target" --receipt "$receipt"` after interruption. Compare completed, pending and conflicting paths. Resolve divergence before approving the new recovery ID. To undo, first inspect the host receipt with `host-rollback --repo OWNER/REPO --receipt /private/path/settings.json` on the same target. The owner must compare current settings and remove only the unchanged added ruleset using GitHub, then verify no remaining rule needs the workflow. The CLI never deletes host settings.

For a local undo without Git history, use `./jpao rollback "$target" --receipt "$receipt"`, then explicitly approve the reviewed deletion and restoration plan with `--approve`. It leaves directories and unrelated work intact. Retain the private receipt and its .used-* markers together to prevent replay. In Git, a reviewed revert is also possible. Run against a quiescent directory. A receipt contains sensitive recovery data and must never be supplied by a target.

Discovery inspects manifests, selected documentation and filenames. It does not scan history or certify that a secret is absent. It ignores version-control internals, node_modules, .venv and Python caches. Special files, links and files over 2 MiB leave an incomplete result. Use a standalone checkout instead of a linked worktree. Limit the target if it exceeds 12,000 entries, 24 levels or 64 MiB. Discovery has a 10-second budget within a 45-second CLI deadline. The standalone check has 20 seconds. Hosted requests use a five-second socket timeout, at most 20 requests, no redirects and no retries.
