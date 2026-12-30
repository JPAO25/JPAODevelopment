# Initialize a repository with the playbook

Use this guide when a repository needs protections before anyone has chosen an application stack. `jpao` is one program for Linux and macOS (x86-64 or ARM) with nothing else to install. Keep it **outside the target**. It makes no network calls except in the two explicit GitHub commands.

## One prompt for an agent

> Initialize this repository using the JPAODevelopment playbook. Follow BOOTSTRAP.md from a trusted checkout or verified release. Inspect without running project code. Recommend a profile from the repository and my description. Show the exact local plan and wait for my approval. Include GitHub CI for a GitHub target. Keep host settings and release separate. Report what passed, what remains deferred and what needs me.

Include a description if you have one. An empty target can start at provisional Foundation. A sensitive financial service can start at Advanced even before choosing its language.

## Get jpao and check it's genuine

Download `jpao-<platform>` for your computer from the [latest release](https://github.com/JPAO25/JPAODevelopment/releases/latest): `linux-x86_64`, `linux-arm64`, `macos-arm64` (Apple silicon) or `macos-x86_64` (Intel). Before running it, check it was built by this repository's release workflow from `main`. That needs the GitHub CLI and contacts GitHub:

```sh
asset=jpao-macos-arm64
gh attestation verify "$asset" --repo JPAO25/JPAODevelopment \
  --signer-workflow JPAO25/JPAODevelopment/.github/workflows/release.yml \
  --source-ref refs/heads/main --deny-self-hosted-runners
chmod +x "$asset" && mv "$asset" ~/bin/jpao   # any folder on your PATH
```

Stop on missing provenance, tool errors or a mismatch. The `jpao.sha256` file beside the downloads only detects a corrupted download; the attestation is what shows who built it. On macOS, if Gatekeeper blocks the first run, allow it under System Settings → Privacy & Security after verifying.

### Check a Skill file before you add it

A Skill is instructions an agent will follow, so check each file the same way. In the folder you downloaded the `.skill` files to:

```sh
for f in *.skill; do
  gh attestation verify "$f" --repo JPAO25/JPAODevelopment \
    --signer-workflow JPAO25/JPAODevelopment/.github/workflows/release.yml \
    --source-ref refs/heads/main --deny-self-hosted-runners || echo "DON'T ADD $f"
done
```

Add only files that say `Verification succeeded`. It proves the file was built from `main` by this repository's Release workflow, on GitHub's own computers. It doesn't prove the instructions are good: a bad change merged to `main` verifies too, so read the changelog before you upgrade.

**Files from v3.0.0 and earlier have no attestation.** For a rollback, compare the file with [the committed list of SHA-256 sums](docs/skill-file-sums.sha256). Run this at the top of a checkout of this repository, with `f` as the file's full path. It prints the release and name, or `DON'T ADD` if it isn't one of them (on Linux without `shasum`, use `sha256sum`):

```sh
f=~/Downloads/adr-review.skill
sum=$(shasum -a 256 "$f" | cut -d' ' -f1)
[ ${#sum} -eq 64 ] && grep "^$sum " docs/skill-file-sums.sha256 || echo "DON'T ADD $f"
```

**Published releases can't be changed** once the owner has turned on Settings → Releases → Enable release immutability. It covers releases published after that: the files and the tag are locked, though the notes can still be edited and a release deleted. Releases from before stay changeable, which is what the list of sums is for. A bad release is never replaced: a new patch version fixes it.

`jpao init` at a terminal opens the installer screens. Every other use, and `init` with options such as `--json` or `--approve`, runs the engine directly, which is how agents and scripts use it. From a checkout of this repository, `./jpao` builds the engine with Rust and runs the same commands.

## Install

No signing keys, second computer or administrator. Preview, read the plan, then confirm its ID:

```sh
target=/absolute/path/to/repository
jpao recommend "$target" --description "Public service with user accounts"
jpao init "$target" --github --description "Public service with user accounts" --show-files
jpao init "$target" --github --description "Public service with user accounts" --approve PLAN_ID
jpao check "$target"
```

The preview shows the recommended and selected profiles, evidence, open questions, deferred checks, changes and their hashes, conflicts, permissions, the undo receipt and a plan ID. Use `--json` for structured output. Without `--approve` nothing changes. Repeat the preview's exact arguments when you approve: the ID covers the target, files, modes, receipt and revision, so if anything changed since the preview, nothing is written. An agent can pass allowlisted facts such as `--fact accounts --fact database` instead of free text. Keep secrets out of arguments. Text can raise a minimum but never approves a change.

The engine keeps a private recovery receipt in `~/.jpao/receipts/` (folder 0700, files 0600) and prints it. Pass `--receipt /path` to choose another private location outside the target. The receipt holds earlier copies of replaced files. Never commit it.

Review and commit the changes through a branch. Omit `--github` for a local-only project; with it, the installer writes a CI file locally and makes no API calls. No project scripts, builds, migrations or deployments run during initialization.

**Agents:** any program running as you can confirm a plan too. That's an accepted trade-off ([ADR-0007](docs/adr/0007-owner-onboarding.md)). Your real gate is on GitHub: pull requests, required checks, and only you merging and releasing. Never give an AI agent a GitHub token that can administer the repository.

### First CI installation on an existing GitHub branch

For an existing repository whose default branch has no trusted checker, first install **without** `--github` and merge that local-only baseline. Then preview `upgrade --github` against the merged revision and approve it. The protected checker permits this first addition only for its pinned workflow digest. A one-step CI PR without a trusted base can't validate itself. A new empty repository can use the combined install for its initial commit.

The baseline rejects changes to the checker or workflow even if the proposed record agrees with the new bytes. To upgrade either, review the new version and diff, keep another required check active while you swap it, and verify the new one before requiring it again. An ordinary PR can't authorize its own checker replacement.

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

### Release evidence

`status --environment production --json` reports a candidate ID bound to the target's identity, contents, revision, profile, facts, bundle, environment and policy. A change means collecting evidence again. Keep your evidence record in a file you review, for example in the repository through a pull request, and pass it with `status --evidence FILE`.

The following is the shape of a **single** control in the record. Use the exact scopes and IDs from status, today's UTC date, and references you can check later, such as CI run links.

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
      "reference": "<ledger, grants and behaviour results>",
      "matchesSource": true,
      "grantsVerified": true,
      "behaviorVerified": true
    }
  ]
}
```

Add one row per applicable scope from the current report. Use `verified` for reviewed results, `failed` for failure, and `absent` only with evidence of absence. A local-only project can document the absence of a host and supply equivalent review evidence for `draft-pr`. A verified host requires `rulesVerified: true` plus `workflowProtection`, `docsPr` and `readyPr` references. The `security-review` row requires `registerReviewed: true` and `noOpenHighOrCritical: true`. For `secret-scan` (Moderate and Advanced), reference the CI run that scanned the source, full history and release artifacts. An `exception` requires owner, reason and ISO expiry and blocks readiness.

Don't supply `one-check` (computed) or `owner-release`. The release decision is GitHub-native: release through a protected `production` environment with you as its required reviewer. `release: verified` means everything before that decision passed. `blocked` and `pending_review` both mean don't release. Status is read-only. It never publishes or deploys.

For Moderate and Advanced, maintain the generated risk table with all seven cells filled, severity Critical, High, Medium or Low, status Open or Closed, and due date YYYY-MM-DD. Preserve its header. Open Critical or High findings and missing or malformed registers fail the check. Existing portable projects with an earlier seed must add the Status column manually.

## GitHub settings are separate

Your GitHub sign-in is the authorization. Set `GH_TOKEN` to a token scoped to the one repository: read access to metadata, contents, actions and rules to inspect, and administration write only to apply. No credential belongs in an argument, project record or report.

1. Merge the baseline and confirm a passing push on the default branch. Test a docs-only PR and a draft becoming ready, and confirm the exact job runs.
2. Run `jpao host "$target" --repo OWNER/REPO`. This contacts only the GitHub API for that repository. The engine checks that the default branch carries the installed record, the reviewed workflow and checker, and a successful baseline run, and shows the ruleset it would add. Advanced also needs a `.github/CODEOWNERS` file on the default branch.
3. Repeat with `--approve PLAN_ID`. This adds a strict baseline check, blocks deletion and force pushes, requires an approving review, dismisses stale approvals, requires last-push approval and resolved threads, and requires code-owner review on Advanced. It preserves other rules and reads the result back before reporting success. It doesn't grant owner-only merge rights, change billing or enable platform secret scanning. Then check that a deliberately failing PR can't merge.
4. If GitHub refuses access, a response is lost or a feature is unsupported, inspect the rules in GitHub. Never retry a write blindly. A second read recognizes a complete active ruleset with no bypass actors. Split policies or hidden bypass lists need a manual review.

## Recovery and limits

After an interruption, preview `jpao resume "$target" --receipt RECEIPT`, compare completed, pending and conflicting paths, then approve its ID. To undo, preview `jpao rollback "$target" --receipt RECEIPT` and approve its ID. Rollback leaves directories and unrelated work intact, and each recovery plan can be used once. In Git, a reviewed revert also works. Run against a quiet directory.

When a rollback preview shows `requiresClearance`, it removes CI. First remove any GitHub rule that requires the Playbook check: `host-rollback --repo OWNER/REPO --receipt SETTINGS_RECEIPT` shows exactly what was added. The CLI never deletes host settings; you remove the unchanged ruleset in GitHub. Resume requires the original revision and bundle, complete discovery and a fresh baseline check.

### Private records and retention

Treat receipts as confidential: they hold earlier copies of files. Keep them outside the project and outside agent logs. Keep receipts and their `.used-*` markers for the rollback window, at least 30 days after a verified install. Keep unresolved operations until investigated. A pending receipt with no final `.audit` requires inspection. The separate redacted audit records contain operation and target hashes, policy, version, outcome, time, approval reference, change count and recovery context. Retain them for 90 days by default. After the retention window and any applicable hold, the owner retires the records and backup copies under the organization's secure disposal policy. The CLI never automatically deletes recovery evidence.

### Scope

The lock coordinates cooperating installers only. Keep other writers and untrusted processes off the target while applying changes. New files use exclusive atomic rename on Linux or macOS. Unsupported filesystems stop the operation. Ordinary file modes are preserved. Review custom ACLs, ownership and other metadata separately before replacing managed files.

Discovery inspects manifests, selected documentation and filenames. It does not scan history or certify that a secret is absent. It ignores version-control internals, node_modules, .venv and Python caches. Special files, links and files over 2 MiB leave an incomplete result. Use a standalone checkout instead of a linked worktree. Limit the target if it exceeds 12,000 entries, 24 levels or 64 MiB. Discovery has a 10-second budget within a 45-second CLI deadline. The standalone check has 20 seconds. Hosted requests use a five-second socket timeout, at most 20 requests, no redirects and no retries.
