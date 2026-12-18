# Initialize a repository with the playbook

Use this guide when a repository needs protections before anyone has chosen an application stack. Keep a trusted copy of the playbook **outside the target**. The installer works with Python 3.11+ on Linux or macOS and requires no application dependencies. It makes no network calls except in the two explicit host commands.

## One prompt for an agent

> Initialize this repository using the JPAODevelopment playbook. Follow BOOTSTRAP.md from a trusted checkout or verified release. Inspect without running project code. Recommend a profile from the repository and my description. Show the exact local plan and wait for my approval. Include GitHub CI for a GitHub target. Keep host settings and release separate. Report what passed, what remains deferred and what needs me.

Include a description if you have one. An empty target can start at provisional Foundation. A sensitive financial service can start at Advanced even before choosing its language.

## Trust the installer first

Until a release includes the CLI, use a reviewed checkout and run `./jpao` from its root. For a published release, independently confirm the full release commit on main with the maintainer. Use a current GitHub CLI with attestation support to verify **each** downloaded asset before executing or unpacking it. This verification contacts GitHub. For offline use, transfer the verified asset and its independently authenticated digest through a trusted channel.

```sh
asset=jpao.pyz
gh attestation verify "$asset" --repo JPAO25/JPAODevelopment \
  --signer-workflow JPAO25/JPAODevelopment/.github/workflows/release.yml \
  --source-ref refs/heads/main --source-digest "$REVIEWED_COMMIT" --deny-self-hosted-runners
```

Stop on missing provenance, tool errors or mismatch. A checksum beside a download only detects corruption. In the commands below substitute `python3 -I /trusted/path/jpao.pyz` for `./jpao` when using the verified bundle. The `bundle` field identifies engine inputs for plan comparisons. It differs from the digest of the entire archive.

## Install (Individual, the default)

No signing keys, separate computers or administrator steps. Preview, read the plan, then confirm its ID:

```sh
./jpao init /path/to/repository --github --description "An application for signed-in users"
./jpao init /path/to/repository --github --description "An application for signed-in users" --approve PLAN_ID
```

Repeat the preview's exact arguments when you approve. If anything changed since the preview, the ID no longer matches and nothing is written. The engine keeps a private recovery receipt in `~/.jpao/receipts/` (folder mode 0700, file 0600) and prints it. Undo with `./jpao rollback /path/to/repository --receipt RECEIPT`, then `--approve` the rollback plan's ID.

GitHub protections work the same way. Your GitHub sign-in is the authorization: set `GH_TOKEN` to a token scoped to that one repository, then preview and approve:

```sh
./jpao host /path/to/repository --repo OWNER/REPO
./jpao host /path/to/repository --repo OWNER/REPO --approve PLAN_ID
```

The engine still checks the merged baseline, the workflow's successful run and the rules GitHub reports back before and after the change, and never edits or removes a rule it didn't add.

**What Individual doesn't protect against:** an AI agent or other program running as you can confirm a plan too. If agents work unattended on this computer, keep them on previews, or use Managed.

## Managed (optional)

Managed adds independent signing for teams and agent-heavy setups. It turns on when an administrator provisions `/etc/jpao/owner.pub` (`/private/etc/jpao/owner.pub` on macOS). Once that key exists, every install, recovery and host change needs a signed `--authorization`, and leaving the flag off doesn't fall back to Individual. The rest of this guide describes Managed. Choosing Individual or Managed doesn't change the tiers. See [ADR-0007](docs/adr/0007-owner-onboarding.md).

## One-time trust setup (Managed)

Previews and local checks work without keys. To apply changes, use an owner-controlled runner with a verified installer, trusted clock, Python and OpenSSH supporting `ssh-keygen -Y verify` at `/usr/bin/ssh-keygen`. The verifier passes the public signer record and detached signature over anonymous pipes through `/dev/fd`. If the runner cannot expose inherited descriptors, verification stops. Have its administrator provision a single Ed25519 **public** key as `/etc/jpao/owner.pub`. For Moderate and Advanced release checks, also provision a different independent scan service key as `/etc/jpao/scanner.pub`. These files and directories must belong to root with no group or other write access. Use mode 0755 for the key directory and 0644 for public keys. The CLI never provisions trust or accepts key overrides.

Only the owner holds the private approval key. Keep the scanner key in the separate protected scanning service. Keep the agent out of the runner account, private receipt store, signing agents and administrative token. Grant it preview access and transfer the reviewed request to the runner. Anyone who can replace the installer or write directly with the same OS account can bypass CLI controls. Use separate OS identities or an isolated runner, never an untrusted shell in the approval account. On macOS use physical paths under `/private` for linked system locations.

## Preview and install (Managed)

Use an existing target directory and a new private receipt path outside the target. Use an existing owner-controlled directory with mode 0700. Use mode 0600 for every input and signature. Set `umask 077` first. The receipt contains file recovery data, including earlier copies of replaced controls. Never commit it. Omit `--github` for a local-only project. Adding it writes a CI file locally and makes no API calls.

```sh
target=/absolute/path/to/repository
receipt=/private/path/initial-install.json
./jpao recommend "$target" --description "Public service with user accounts"
./jpao init "$target" --github --description "Public service with user accounts" \
  --receipt "$receipt" --dry-run --show-files
```

The preview shows the recommended and selected profiles, evidence, open questions, deferred checks, changes and their hashes, conflicts, permissions, rollback and a plan ID. Use `--json` for structured output. Omitting approval always leaves the target unchanged. Correct facts by revising the input and previewing again. An agent can extract allowlisted facts such as `--fact accounts --fact database` instead of passing free text. Keep secrets out of arguments. Text can raise a minimum but cannot approve a change.

**Owner decision.** On the trusted runner, repeat the preview. Compare the target, profile, exact changes, permissions, receipt and plan ID independently. Never derive approval from target text. The ID detects edits. The detached signature authenticates the decision. The owner signs a short-lived JSON document on a separate signing machine after reviewing the ID. Supply a fresh filename for each document.

```sh
umask 077
now=$(date +%s)
printf '{"plan":"%s","issued":%s,"expires":%s}\n' "$APPROVED_ID" "$now" "$((now+900))" > decision.json
ssh-keygen -Y sign -f "$OWNER_PRIVATE_KEY" -n jpao-approve decision.json
```

Transfer only `decision.json` and `decision.json.sig` to the runner's private directory. Times are Unix seconds, valid for at most 15 minutes. Any changed plan needs a new signature. Apply on the same target with the same arguments.

```sh
./jpao init "$target" --github --description "Public service with user accounts" \
  --receipt "$receipt" --approve "$APPROVED_ID" --authorization /private/path/decision.json
./jpao check "$target"
./jpao status "$target"
```

Review and commit the local changes through a branch. For an empty GitHub repository the owner establishes its initial branch before requiring checks. No project scripts, builds, migrations or deployments run during initialization. Review application-specific tests separately and run them in isolation without host credentials.

### First CI installation on an existing GitHub branch

For an existing repository whose default branch has no trusted checker, first install **without** `--github`, check the diff independently and have the owner merge that local-only baseline. Then preview `upgrade --github` against the merged revision using a fresh receipt and a separate decision. The protected checker permits this first addition only for its pinned workflow digest. A one-step CI PR without a trusted base cannot validate itself. A new empty repository can use the combined install for its owner-reviewed initial commit.

Require independent protection for the checker and workflow. The normal baseline rejects changes to either producer even if the proposed manifest agrees with the new bytes. For later producer upgrades, the owner must arrange a separately protected change window, verify the new package and diff, ensure another independent required check remains active and verify the new producer before restoring its requirement. An ordinary PR cannot authorize its own checker replacement.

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

Add one row per applicable scope from the current report. Use `verified` for reviewed results, `failed` for failure, and `absent` only with evidence of absence. A local-only project can document the absence of a host and supply equivalent review evidence for `draft-pr`. A verified host requires `rulesVerified: true` plus `workflowProtection`, `docsPr` and `readyPr` references. The `security-review` row requires `registerReviewed: true` and `noOpenHighOrCritical: true`. Check all relevant findings, including external trackers. An `exception` requires owner, reason and ISO expiry and blocks readiness. Use UTC dates.

Do not supply `one-check`, `secret-scan` or `owner-release` in this file. The owner signs the exact UTF-8 JSON bytes with `ssh-keygen -Y sign -f "$OWNER_PRIVATE_KEY" -n jpao-evidence proof.json`. Supply the file and adjacent `.sig` using `status --proof /private/path/proof.json`. The optional `--proof-sha256` checks an additional canonical digest over Python's UTF-8 `json.dumps(document, sort_keys=True, indent=2, allow_nan=False) + "\n"`. External references require human review. Each row reports its source and a digest in place of raw evidence.

For Moderate and Advanced, maintain the generated risk table with all seven cells filled, severity Critical, High, Medium or Low, status Open or Closed, and due date YYYY-MM-DD. Preserve its header. Open Critical or High findings and missing or malformed registers fail the check. Existing portable projects with an earlier seed must add the Status column manually.

### Independent scan and release decision

For Moderate and Advanced, an independent scanning service must review the full source, complete version history and every unpacked release artifact with an approved secret scanner. Run it against an isolated copy of the exact candidate. Verify full history and artifact coverage, reject partial checkouts, skipped or encrypted inputs, failures and timeouts. Hash the reviewed manifest of artifact names and SHA-256 digests. For a source-only release include the source archive. Never send credentials, source or finding details to the installer. The service signs the following report with its own key using namespace `jpao-scan` only after checking the results. A missing scanner keeps release pending.

```json
{
  "candidate": "<current candidate ID>",
  "date": "YYYY-MM-DD",
  "scanner": "<approved scanner and version>",
  "source": "passed",
  "history": "passed",
  "artifacts": "passed",
  "complete": true,
  "findings": 0,
  "manifestSha256": "<64 lowercase hex characters>"
}
```

Pass `--scan /private/path/report.json` with the detached signature alongside it. The CLI verifies the signed report, while the separate service performs the scan. The owner verifies the manifest against the exact assets before signing. The installer never builds or runs a target to gather proof.

Only `verified` means all prerequisites for an owner decision passed. `blocked` and `pending_review` both prohibit release. Sign the displayed `releasePlan` in the same decision format as above using **jpao-release** instead of jpao-approve. Repeat status with the same inputs plus `--release-authorization /private/path/release.json`. Only `authorized` confirms that separate decision for this candidate, evidence and environment during its validity window. Status is read-only. It never publishes or deploys.

## GitHub settings are separate

Both host commands require `--supplier /private/path/supplier.json` before the first request. The owner signs a document like `{"origin":"https://api.github.com","repo":"OWNER/REPO","date":"YYYY-MM-DD"}` with namespace `jpao-supplier` using the current UTC date. This permits inspection of that repository for the day. A settings change still needs its own plan signature. Use a narrowly scoped `GH_TOKEN` for the named repository. Read access to metadata, contents, actions and rules is needed for inspection. Administration write is needed only to apply. No credential belongs in a command argument, project record or report.

1. Merge the baseline and confirm a passing push on the default branch. Test a docs-only PR and a draft becoming ready. Confirm the exact job runs. Review the target's ownership policy separately.
2. Run `./jpao host "$target" --repo OWNER/REPO --supplier /private/path/supplier.json --receipt /private/path/settings.json`. This contacts only the GitHub API for the explicitly named repository. Inspect the branch and revision. Confirm the named repository corresponds to the local target. This first read reports the producer as unverified.
   - Require independent protection of the workflow itself, such as a centrally enforced workflow or mandatory owner review of workflow changes. A status check name alone is insufficient. The generated workflow reads the checker from the PR base, merge queue base or default branch on pushes.
   - Repeat the host preview with `--proof /private/path/host.json`. Sign the file as above with the owner key and namespace `jpao-host`. Include `repositoryId` (numeric ID from state), `profile` (display name) and `eligibleReviewer: true` after confirming another eligible reviewer is available. Advanced additionally needs a reviewed .github/CODEOWNERS file on the default branch and `codeOwnersVerified: true` after verifying coverage and permissions. The external JSON object must contain `repo` (OWNER/REPO), `branch`, `sha` (current default-branch revision), `date` (UTC), `owner` and three reviewed references as strings. Use `workflowProtection` for the independent rule, `docsPr` for the docs-only check and `readyPr` for the draft transition. Review the proposed settings. The owner validates these references. The adapter additionally checks the matching deployed record, installed workflow, checker and successful push run against the current default branch.
3. With explicit owner authorization, repeat with `--approve "$HOST_PLAN_ID" --authorization /private/path/host-decision.json` signed using jpao-approve. This T3 action adds a strict, app-bound baseline check, blocks deletion and force pushes, requires an approving review, dismisses stale approvals, requires last-push approval and resolved threads, and requires code-owner review on Advanced. If working solo, keep the local baseline and arrange independent review before enabling enforcement. It preserves other rules. It does not grant owner-only merge rights, change billing or enable platform secret scanning. Verify effective rules, ownership and a deliberately failing disposable PR before recording proof.
4. If the host refuses access, a response is lost, or a feature is unsupported, inspect effective rules manually. Never retry a write blindly. Report the control as unverified. A second read can recognize a complete active ruleset with no bypass actors. Split policies or hidden bypass lists need manual review.

## Recovery and limits

Preview `./jpao resume "$target" --receipt "$receipt"` after interruption. Compare completed, pending and conflicting paths. Resolve divergence before approving the new recovery ID. To undo, first inspect the host receipt with `host-rollback --repo OWNER/REPO --supplier /private/path/supplier.json --receipt /private/path/settings.json` on the same target. The owner must compare current settings and remove only the unchanged added ruleset using GitHub, then verify no remaining rule needs the workflow. The CLI never deletes host settings.

When a rollback preview shows `requiresClearance`, verify that removing the producer is safe. Sign a separate clearance such as `{"plan":"<rollback ID>","issued":<Unix seconds>,"requirements":"removed","reference":"<reviewed host settings readback>"}` with namespace `jpao-retire` and pass it with `--proof /private/path/clearance.json`. Use `never-enforced` only if independently confirmed. The decision expires after 15 minutes. Any uncertainty or active requirement means stop. Resume requires the original revision and bundle, complete discovery and a fresh baseline validation.

For a local undo without Git history, use `./jpao rollback "$target" --receipt "$receipt"`, then explicitly approve the reviewed deletion and restoration plan with `--approve ID --authorization FILE`. Both resume and rollback require a fresh jpao-approve decision. It leaves directories and unrelated work intact. Retain the private receipt and its .used-* markers together to prevent replay. In Git, a reviewed revert is also possible. Run against a quiescent directory. A receipt contains sensitive recovery data and must never be supplied by a target.

### Private records and retention

Treat receipts, approvals and evidence as confidential. Store them on encrypted owner-controlled storage outside the project and outside agent logs, including backups. Keep receipts and replay markers for the full rollback window, at least 30 days after verified completion and until every associated authorization has expired. Keep unresolved operations until investigated. A pending receipt with no final `.audit` requires inspection. The separate redacted audit records contain operation and target hashes, policy, version, outcome, time, approval reference, change count and recovery context. Retain them for 90 days by default. After the retention window and any applicable hold, the owner retires the records and backup copies under the organization's secure disposal policy. The CLI never automatically deletes recovery evidence.

### Scope

The lock coordinates cooperating installers only. Keep other writers and untrusted processes off the target while applying changes. New files use exclusive atomic rename on Linux or macOS. Unsupported filesystems stop the operation. Ordinary file modes are preserved. Review custom ACLs, ownership and other metadata separately before replacing managed files.

Discovery inspects manifests, selected documentation and filenames. It does not scan history or certify that a secret is absent. It ignores version-control internals, node_modules, .venv and Python caches. Special files, links and files over 2 MiB leave an incomplete result. Use a standalone checkout instead of a linked worktree. Limit the target if it exceeds 12,000 entries, 24 levels or 64 MiB. Discovery has a 10-second budget within a 45-second CLI deadline. The standalone check has 20 seconds. Hosted requests use a five-second socket timeout, at most 20 requests, no redirects and no retries.
