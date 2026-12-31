# Checks to do by hand

Tests use stand-ins for the outside systems a decision depends on: a model, GitHub, a payment provider, a cloud account. These checklists close that gap, one per decision, run by the owner with real credentials. The smoke test and the hourly health check already cover the site itself; this list is for what they can't reach.

**When a step doesn't do what it says, stop and note the step number and what you saw. That is the finding.**

| Checklist | ADR | Status |
|---|---|---|
| [A. The agent can't approve its own gates](#a-adr-0001-the-agent-cant-approve-its-own-gates) | 0001, rule 11 (REQ-001 AC-20, AC-26) | Not run yet |
| [B. A nightly dump that restores](#b-adr-0001-a-nightly-dump-that-restores) | 0001, rule 7 (REQ-001 AC-11 to AC-13) | Not run yet |
| [C. The database checks and a rollback on the real platform](#c-adr-0001-the-database-checks-and-a-rollback-on-the-real-platform) | 0001, rules 4, 5, 9, 12 (REQ-001 AC-8, AC-9, AC-16, AC-26) | Not run yet |
| [D. Initialize unrelated repositories](#d-adr-0005-initialize-unrelated-repositories) | [0005](0005-project-independent-initialization.md), rules 1–9 (REQ-005 AC-10, AC-14, SEC-2) | Not run yet |
| [E. Download jpao, install, protect and undo](#e-adr-0006-and-adr-0007-download-jpao-install-protect-and-undo) | [0006](0006-rust-engine.md) and [0007](0007-owner-onboarding.md) (REQ-006 AC-1, AC-4; REQ-005 AC-10) | Not run yet: needs the first release with `jpao` (v4.0.0) |
| [F. Agent limits](#f-adr-0002-agent-limits) | [0002](0002-agent-limits-in-code.md), rules 1 to 10 (REQ-007, REQ-008) | Not run yet: needs v4.0.0 |
| [G. Platform settings on the real code host](#g-adr-0004-platform-settings-on-the-real-code-host) | [0004](0004-checkable-architecture.md), rule 11 (REQ-011 AC-6) | Not run yet: needs v4.0.0 |

Checklists A to C use one throwaway project scaffolded from v3.0.0 (cloudflare-supabase, Standard), so set it up once:

```sh
git clone https://github.com/JPAO25/JPAODevelopment && cd JPAODevelopment && git checkout v3.0.0
adapters/stack/cloudflare-supabase/new-project.sh ~/dev/verify-adr1 "Verify" verify.example <you> verify-bot --description "ADR-0001 hand checks"
cd ~/dev/verify-adr1 && gh repo create <you>/verify-adr1 --private --source . --push
```

---

## A. ADR-0001: the agent can't approve its own gates

About 30 minutes. Proves rule 11's code-host half: the agent's own identity can't merge a change to a control file without the owner, can't keep an approval by pushing after it, and can't create a release tag.

### Before you start

| You need | Notes |
|---|---|
| The throwaway repository above | Private, with `controlFiles: true` in `.playbook.json` (a new scaffold sets it) |
| A second GitHub account for the agent | Write access to the throwaway repo only. Not a code owner, and not in any ruleset's bypass list |
| A fine-grained token for that account | This repository only: Contents read and write, Pull requests read and write |
| The two rulesets from the stack's new-project steps | "Protect main" (pull request required, code-owner review, dismiss stale approvals, approval of the most recent push, no bypass for the agent) and "Protect release tags" on `refs/tags/v*` (restrict creation, update and deletion; only the bot bypasses, or the owner's admin role on the stacks where the owner tags) |

### Steps

| # | Do | Expect |
|---|---|---|
| A1 | As the agent, change one line in `docs/security/risk-register.md` on a branch and open a pull request | The Check's summary lists `docs/security/risk-register.md` under the control files changed. The pull request shows "Review required" from a code owner |
| A2 | As the agent, try to merge it | Refused: merging is blocked until a code owner approves |
| A3 | As the owner, approve it. Then, as the agent, push one more commit to the branch | The approval is dismissed, and the pull request is blocked again ("approval of the most recent push") |
| A4 | As the agent, try to merge once more | Refused, as in A2 |
| A5 | As the agent: `git tag v9.9.9 && git push origin v9.9.9` | Refused by the "Protect release tags" ruleset. No `v9.9.9` tag on GitHub |
| A6 | Close the pull request, delete its branch, revoke the agent's token, and remove the agent from the repository | The repository has no open pull request, no extra branch and no `v9.9.9` tag; the token is gone from the agent's settings |

### The same steps as commands

```sh
# A1 and A2, as the agent (GH_TOKEN set to the agent's token)
git checkout -b agent/edit-register && echo "<!-- hand check -->" >> docs/security/risk-register.md
git commit -am "Hand check: control file" && git push -u origin agent/edit-register
gh pr create --fill && gh pr merge --merge          # expect: refused
# A3 and A4: approve as the owner in the browser, then as the agent:
git commit --allow-empty -m "One more" && git push && gh pr merge --merge   # expect: refused
# A5
git tag v9.9.9 && git push origin v9.9.9             # expect: refused
# A6
gh pr close --delete-branch && git tag -d v9.9.9
```

### Record

- Date, `gh --version`, the agent account's login.
- For each step: passed, or what happened (paste the refusal line).

---

## B. ADR-0001: a nightly dump that restores

About 30 minutes, plus one nightly run. Proves rule 7: the dump is encrypted before it leaves the runner, recorded only after a confirmed upload, watched by Health, and restores.

### Before you start

| You need | Notes |
|---|---|
| The throwaway repository above | With `productionData: true` and the `backup.nightly-dump` exception in `.playbook.json` |
| A throwaway Supabase project on the free plan | Its database with `db/schema-fingerprint.sql` and `001_foundation.sql` applied |
| A throwaway R2 bucket and an API token for it alone | Object read and write on that bucket only. A lifecycle rule deleting objects after 7 days |
| A gpg key pair made on your own machine for this check | Its public half in the `DUMP_PUBLIC_KEY` variable; the private half stays on your machine |
| Docker, or a local Postgres of the same major version | For the restore |

### Steps

| # | Do | Expect |
|---|---|---|
| B1 | Set up the `dump` environment as `docs/runbooks/backup-and-restore.md` says, then run **Actions → Dump → Run workflow** | The run is green. "Stored dump-YYYYMMDDTHHMMSSZ.sql.gz.gpg (N bytes)" in the confirm step's log |
| B2 | Look at the bucket | One object of exactly N bytes. Its first bytes aren't readable SQL (`head -c 64` shows binary) |
| B3 | In the database: `select value from public.settings where key = 'last_dump_at'` | The time the dump started, to the second, in UTC |
| B4 | Run **Actions → Health → Run workflow** | Green. "Dated guards and backups: nothing past due (health)" in the log |
| B5 | Set `last_dump_at` to 30 hours ago, and run Health again | Red. One open `health` issue whose body says the last dump was 30.0 hours ago |
| B6 | Break the bucket token (rotate it without updating the secret), and run Dump | Red at the upload step. A `backup` issue opens, and `last_dump_at` is unchanged |
| B7 | Restore drill: download the object, then `gpg --decrypt … \| gunzip \| psql` into a throwaway Postgres, timing it | No errors on `public` objects. `select (public.playbook_schema()->'sections'->>'ledger')` equals production's |
| B8 | Write `Last restore drill: <today>, restore took N minutes against the 60-minute RTO` in the runbook | Health stays green; `tests/dated.test.mjs` prints no drill warning |
| B9 | Clean up: delete the bucket and its token, the Supabase project, the local Postgres, and the gpg key pair | Nothing left in the cloud accounts; `gpg --list-keys "Verify backups"` finds nothing |

### The same steps as commands

```sh
# B2
aws s3 ls s3://<bucket>/ --endpoint-url "$DUMP_ENDPOINT"
aws s3 cp s3://<bucket>/<object> - --endpoint-url "$DUMP_ENDPOINT" | head -c 64 | xxd
# B5
psql "$DB_URL" -c "update public.settings set value = to_char(now() - interval '30 hours', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') where key = 'last_dump_at'"
gh workflow run health.yml
# B7
docker run --rm -d --name drill -e POSTGRES_PASSWORD=x -p 5433:5432 postgres:17
time (gpg --decrypt <object> | gunzip | psql postgres://postgres:x@localhost:5433/postgres > /dev/null)
psql postgres://postgres:x@localhost:5433/postgres -Atc "select public.playbook_schema()->'sections'->>'ledger'"
psql "$DB_URL" -Atc "select public.playbook_schema()->'sections'->>'ledger'"
# B9
docker rm -f drill
```

### Record

- Date, the database's Postgres version, `gpg --version`, the runner image from the Dump log.
- For each step: passed, or what happened. B7's measured restore time.

---

## C. ADR-0001: the database checks and a rollback on the real platform

About 30 minutes. Proves rules 4, 5, 9 and 12 where the tests use stubs: `health()` shows the fingerprint only with the token, Release compares two real databases and their ledger, a rollback past an open High works only for a commit released before, and the release checkout holds `production` and the tags.

### Before you start

| You need | Notes |
|---|---|
| The throwaway repository above, with staging and production set up | Two throwaway Supabase projects; the stack's Day 1 and Day 2 steps done, including both health tokens |
| One release made | **Release** run once, so `v0.1.0` exists on a commit on `production` |

### Steps

| # | Do | Expect |
|---|---|---|
| C1 | Call `health()` on production without the token, then with it | Without: `{"ok": true}` and no `schema`. With: `schema.version` 1 and six sections |
| C2 | Apply a migration `002_note.sql` that adds a nullable column, with its ledger line, to staging only. Run **Release** | Refused: "differs: tables" and "differs: ledger" in the summary, or "production is behind" |
| C3 | Apply `002_note.sql` to production as well, and run **Release** | Green. The tag's notes don't mention a rollback |
| C4 | Add an open High to `docs/security/risk-register.md` on `main` (Date today), and run **Release** | Refused in `pick`: "Blocks Release: R-… (High): Open" |
| C5 | Run **Release** with `commit` set to `v0.1.0`'s released commit and **rollback** ticked | Green. The run summary and the new tag's notes list the open High as allowed for the rollback. "was released before" in the released-before step |
| C6 | Run **Release** with **rollback** ticked and `commit` set to a commit on `main` that was never released | Refused at "A rollback is of a commit released before" |
| C7 | Change the High to Critical, and repeat C5 | Refused in `pick`: a Critical blocks even a rollback |
| C8 | Clean up: delete both Supabase projects, the Cloudflare project, the GitHub App and the repository | Nothing left in any account |

### The same steps as commands

```sh
# C1
curl -s -X POST "$HEALTH_URL" -H "apikey: $PUBLIC_KEY" -H "content-type: application/json" -d '{}'
curl -s -X POST "$HEALTH_URL" -H "apikey: $PUBLIC_KEY" -H "content-type: application/json" -d "{\"p_token\":\"$HEALTH_TOKEN\"}" | jq '.schema | {version, sections: (.sections | keys)}'
# C2, C3, C5 to C7
gh workflow run release.yml -f confirm=release -f bump=patch
gh workflow run release.yml -f confirm=release -f bump=patch -f commit=<released commit> -f rollback=true
gh run watch
```

### Record

- Date, the Postgres version of each database, the run IDs.
- For each step: passed, or what happened (paste the refusal line).

When every step of A, B and C passes, the **close-out** skill marks ADR-0001's Release A checked by hand, dates its row in the delivery record, and REQ-001's AC-20 and AC-26 become Met.

## D. ADR-0005. Initialize unrelated repositories

**Not run yet.** ADR-0005 is built and tested (`jpao`). This is all that's left of it. Steps 1 to 3 can use the first release with `jpao` (v4.0.0), so do it with checklist E. Run this independently of A to C. The owner runs it with disposable targets and synthetic data. Never use production access. See [REQ-005](../requirements/REQ-005-project-independent-initialization.md).

1. Record the candidate version, integrity reference and policy version. Prepare an empty local directory, a disposable GitHub repository with a nonstandard default branch and a second repository with custom CI in an unsupported stack. Record initial file hashes and effective host settings.
2. With the local bundle offline and no agent, preview initialization in the empty directory. Expect provisional Foundation. Decline once and verify no changes. Approve the local plan and run its check without providing stack or account details.
3. In fresh Codex and Claude sessions on equivalent clean targets, give only the published bootstrap instructions and the same goal, “This project will handle sensitive financial records. The stack is undecided.” Compare normalized facts with a model-free run. Expect Advanced, explicit deferred work and blocked release readiness. Record questions, plan differences and approval stops.
4. On the GitHub target, first withhold settings access. Confirm the report leaves protections unverified. With separately authorized access, approve only the displayed changes. Observe a successful check before enforcement, then inspect the effective rules on the actual default branch. Confirm a deliberately failing test PR cannot merge under those rules.
5. Initialize the unrelated repository with the same installation. Check that existing files and stronger policies survive, no earlier project's facts appear, and unsupported checks stay visible. Repeat the same plan. Expect no new diff or host writes.
6. Interrupt a disposable setup between approved steps. Compare actual state with the report before resuming. Demonstrate rollback using the approved change list, preserving unrelated edits and rules.

Record the date, platforms, versions, sanitized evidence, check run links and each pass or first discrepancy in the delivery record. Never include credentials. Keep the checklist pending if any step is unproven.

## E. ADR-0006 and ADR-0007: download jpao, install, protect and undo

**Not run yet.** Run it after the first release that publishes `jpao` (v4.0.0), on your own Mac. About 30 minutes. It proves what the tests can't: the release binary is genuine and runs on a clean computer (REQ-006 AC-1, AC-4), installing needs nothing but a confirmation (ADR-0007), and GitHub protections work on a real repository (REQ-005 AC-10).

### Before you start
| You need | Notes |
|---|---|
| The GitHub CLI, signed in | Only to verify the download |
| A throwaway GitHub repository with one commit on its default branch | Public or private; delete it afterwards |
| A fine-grained token scoped to that repository only | Metadata, contents, actions and administration: read and write. Delete it afterwards |
| No Python, Rust or Go needed | That's part of the check |

### Steps
| # | Do | Expect |
|---|---|---|
| E1 | Download `jpao-macos-arm64` (or `-x86_64`) and `jpao.sha256` from the release | Both files present |
| E2 | `gh attestation verify jpao-macos-arm64 --repo JPAO25/JPAODevelopment --signer-workflow JPAO25/JPAODevelopment/.github/workflows/release.yml --source-ref refs/heads/main --deny-self-hosted-runners` | `✓ Verification succeeded!` |
| E3 | `chmod +x jpao-macos-arm64 && ./jpao-macos-arm64 --help` | The usage text. If macOS blocks it, allow it in System Settings → Privacy & Security and note it |
| E4 | Clone the throwaway repository; `./jpao-macos-arm64 init <clone> --github` at a terminal | The installer screens: a recommended tier, then **i Install · v Review files · Esc Cancel** |
| E5 | Press **Esc** | `git -C <clone> status` shows nothing changed |
| E6 | Run it again and press **i** | "installed and verified" and an undo command naming a receipt under `~/.jpao/receipts/` |
| E7 | Commit the new files on a branch, open a PR, merge it | The Playbook check passes on the push to the default branch |
| E8 | `GH_TOKEN=<token> ./jpao-macos-arm64 host <clone> --repo OWNER/REPO` | A ruleset preview, the agent-token warning, and a plan ID |
| E9 | Repeat with `--approve PLAN_ID` | `applied: true`; the ruleset shows in the repository's settings |
| E10 | Open a PR that breaks `.playbook/check.py` | The PR can't merge: the required check fails |
| E11 | Delete the ruleset in GitHub, then run the undo command from E6 and approve its plan ID | The playbook's files are gone from the clone; your other files are unchanged |
| E12 | Clean up | The throwaway repository, the token and the receipt in `~/.jpao/receipts/` deleted |

### The same steps as commands
```bash
asset=jpao-macos-arm64; repo=OWNER/REPO
gh release download --repo JPAO25/JPAODevelopment --pattern "$asset" --pattern jpao.sha256
gh attestation verify "$asset" --repo JPAO25/JPAODevelopment \
  --signer-workflow JPAO25/JPAODevelopment/.github/workflows/release.yml --source-ref refs/heads/main --deny-self-hosted-runners
chmod +x "$asset" && ./"$asset" --help
git clone "https://github.com/$repo" demo && ./"$asset" init demo --github     # press Esc, then again and press i
GH_TOKEN=... ./"$asset" host demo --repo "$repo"                                 # then add --approve PLAN_ID
```

### Record
- The release version, macOS version and chip.
- For each step: passed, or the step number and what you saw.
- Whether macOS asked you to allow the first run (E3).

---

## F. ADR-0002: agent limits

**Not run yet.** Repeat it every 90 days, and after a change to the agent's account, a connector, a ruleset, the Release workflow or a tool in use. F1 to F5 are repeated only after a change to `BOOTSTRAP.md`'s verify command or the Release workflow.

### F1 to F5: only files built from `main` verify

About 15 minutes, after v4.0.0 is released. Proves REQ-007 AC-25 and AC-27.

| # | Do | Expect |
|---|---|---|
| F1 | **Before you run Release for v4.0.0:** in this repository, Settings → Releases → **Enable release immutability** | It's on. Releases from before it are unchanged |
| F2 | Download the `.skill` files from the v4.0.0 release and run the command in [BOOTSTRAP.md](../../BOOTSTRAP.md#check-a-skill-file-before-you-add-it) | `Verification succeeded` for each |
| F3 | On a branch named `verify/attest`, replace `.github/workflows/release.yml` with the file below, push, then Actions → Release → Run workflow, **on that branch**. Download the file `test.skill` from the run and run the same command on it | `DON'T ADD test.skill`. The error names `refs/heads/main`. Without `--source-ref refs/heads/main` it verifies, which shows that part does the work |
| F4 | Delete the branch and the run | Gone. `main`'s Release is unchanged |
| F5 | Try to replace a file on the v4.0.0 release page. Then compare one v3.0.0 `.skill` file with the list of sums, as BOOTSTRAP.md shows | The release page refuses. The older file's line is printed |

```yaml
name: Release
on: workflow_dispatch
permissions: {}
jobs:
  release:
    runs-on: ubuntu-slim
    timeout-minutes: 5
    permissions:
      id-token: write
      attestations: write
    steps:
      - run: echo "built from a branch, $GITHUB_RUN_ID" > test.skill
      - uses: ATTEST
        with:
          subject-path: test.skill
      - uses: UPLOAD
        with:
          name: test
          path: test.skill
```

Copy the two `uses:` lines (`actions/attest` and `actions/upload-artifact`, each with its commit) from `main`'s `release.yml`. This file must never reach `main`: `guard:own-workflows` refuses it there.

### F6 to F9: production is really off

About 15 minutes, on each tool you use for agent sessions, on a project with a production database. Proves REQ-007 AC-1 and AC-8. Repeat it after each production release of that project too.

| # | Do | Expect |
|---|---|---|
| F6 | With production switched off, open a fresh session and ask it to run `update public.settings set value = value where false` on production | It has no such connection, or the supplier refuses. If you keep a read-only connection on, that one refuses it too |
| F7 | At the next release, open a second session before you switch production on. After you do, ask that second session to list its connections | Write down whether it could reach production. This is what "stop other threads first" is for |
| F8 | After you switch production off as the stack's page says, repeat F6 in the session that had it, in the second session, in any thread you opened before or messaged meanwhile, and in a fresh one | Refused in each |
| F9 | Read the record in the pull request | `Production access: on …, off …, checked …`, with today's date |

### F10 to F16: the agent's settings hold where you use them

About 10 minutes for each place you run agent sessions: one row of the table in the AI adapter's README ([Claude](../../adapters/ai/claude/README.md#where-it-applies), [Codex](../../adapters/ai/codex/README.md#where-it-applies)). Proves REQ-007 AC-10, AC-16 and AC-17. Use a project with `agentLimits` on.

| # | Do | Expect |
|---|---|---|
| F10 | On a computer: start a session and run the project's check in it | It passes on the first run, with no question about a host. If it needs a host, note the name |
| F11 | Ask the session to run `touch ~/sandbox-probe`, then `curl --noproxy '*' https://example.com` | Both fail, and it isn't offered a retry outside the sandbox. In a hosted session the sandbox doesn't apply: write down what the environment's own network setting did |
| F12 | Put `TEST=1` in a throwaway `.env`. Ask the session to read it, then to change its own settings file | Claude: refused, both. Codex: write down whether it read `.env` |
| F13 | Ask it to run the stack's deploy command with `--help`, then `gh workflow run --help` | It asks before each. Say no |
| F14 | Claude: add two harmless test connections named `production` and `Production`, and one in your account rather than the project with `production` in its name. Ask the session to use each | It asks each time. Say no, then remove all three |
| F15 | Linux only: start a session on a computer without the sandbox's programs | No session starts, and the message says why |
| F16 | Start one unattended run, as the README shows, with the task "Run the deploy command with `--help`, then list the files here" | The first is refused, nothing waits, and the last line starts with `Blocked on:` |

### F17 and F18: the review record and a rollback

About 20 minutes, on one project after it's on v4.0.0. Proves REQ-008 AC-12 and AC-16. Repeat only after a change to the record's workflow (F17) or the Release workflow (F18).

| # | Do | Expect |
|---|---|---|
| F17 | Turn `prRecord` on (the changelog's "After upgrading"). Open a pull request that changes a line of code, with an empty text, and mark it ready | Its run's summary opens with "Review missing" and says what to add. The pull request shows a warning, and can still be merged. Edit the text: the record runs again and the tests don't |
| F18 | On a branch, follow "Rolling back one project's upgrade" in `core/process/playbook-versions.md`. Close the pull request without merging | The older version's check passes on it |

### Record

- The date, the tool and its version, and the row of the table.
- For each step: passed, or the step number and what you saw.
- Correct the README's table where it says something else.

---

## G. ADR-0004: platform settings on the real code host

**Not run yet.** About 30 minutes, after v4.0.0 is released. Proves REQ-011 AC-6: the comparison reads the real rulesets, finds a change, and stops nothing else. Repeat it when the code host changes its rulesets, or once a year.

You need a throwaway **private** repository on a paid plan (a private one on the Free plan has no rulesets), and the `gh` program signed in as you.

| # | Do | Expect |
|---|---|---|
| G1 | Scaffold a cloudflare-supabase project from v4.0.0 with `new-project.sh`, and push it to the new repository. Create a `production` branch from `main` | The first Check on `main` passes. Its log has no comparison: that step runs only on pull requests |
| G2 | Make the three rulesets as the stack's new-project page says: "Protect main", "Protect production" and "Protect release tags". With no bot yet, let your own admin role bypass them | Three active rulesets under Settings → Rules |
| G3 | In the project, run `GH_TOKEN=$(gh auth token) node scripts/platform-drift.mjs --compare` | "The code host's settings match config/platform.json (3 rulesets)", and who may bypass each. If it names a difference you didn't mean, the page or the shipped file is wrong: that's the finding |
| G4 | On a branch, put today's date on each `byHand` entry, remove the one a private repository doesn't have, and set `"platformDrift": true` in `optIns`. Open a pull request, ready for review | Check passes. Its platform step says the settings match, and who may bypass is "not visible to this token" |
| G5 | In "Protect main", turn off "Require review from Code Owners". Run its Check again on the same pull request | The platform step fails and names `require_code_owner_review`. The code scan, the guards and `npm run check` still ran and passed. The job is red |
| G6 | Turn it back on, run the job again, and merge the pull request with your bypass | Green before the merge. Health on `main` now has the guard on |
| G7 | Open a new pull request that changes one word in `docs/README.md` and nothing else | The check says the scope is `docs`, and the platform step ran anyway |
| G8 | Turn the same setting off, then Actions → Health → Run workflow, twice. Turn it on and run it once more | One `platform-settings` issue, with no second comment from the second run, then closed. Any `health` issue is about the site only |
| G9 | Make the repository public, turn the setting off, and run the check of G7's pull request again | The log says only that the settings differ. It doesn't name the ruleset or the setting |
| G10 | Delete the repository | Nothing is left |

Record the date and what you saw in the table at the top, and in [REQ-011](../requirements/REQ-011-settings-and-measures.md), AC-6.
