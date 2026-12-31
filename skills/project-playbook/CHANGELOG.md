# Playbook changelog

One section per playbook version. Each says what changed and what a project must do after `playbook-drift.mjs --apply`. How versions work: `process/playbook-versions.md`.

## Unreleased

- **How a pull request was reviewed is shown next to it (ADR-0002 rule 5).** With the new `prRecord` opt-in, a workflow of its own compares the pull request's text with what it changes and writes one line: "Review recorded", "Review missing" with what to add, "Review owed" for an urgent fix, or "Not checked". It never blocks a merge.
  - **`guard:pr-record`**: control files, workflows, migrations, dependency files, access, interfaces and agents' instructions need two reviewers, whatever the text says. A review counts for the commit it read. A removed test needs a reason, and over 400 changed lines it asks why. Dependabot's own updates are recognised by their signatures. The rules and the script come from `main`, and the text is never printed.
  - **The pull request template** has the lines "Reviewed commit:", "Reviewer 1:" and "Reviewer 2:".
  - **After upgrading** with `playbook-drift.mjs --apply`, nothing is required, and only the new lines in the pull request template change. To turn it on, now or later in v4.x:
    1. Give `/config/pr-record.json` and `/scripts/pr-record.mjs` a line with your login in `.github/CODEOWNERS`.
    2. Set `"prRecord": true` in `.playbook.json`'s `optIns`, and run `--apply` again. The workflow, its script and its settings arrive now.
    3. Add a row for `pr-record.yml` to `docs/architecture/ci-cd.md`, and run the check. The record's tests need Git 2.41 or later on your computer.
    4. In `config/pr-record.json`, list the paths of yours that decide who may do what, and any prompt outside a `prompts/` folder (`access`), and your public interfaces.
    5. Don't make "Pull request record" a required check: it only reports.
- **The code host's settings are declared and compared, and delivery is measured from the record (ADR-0004 rules 11 to 14).** Two new guards. The comparison is off everywhere until a project has done its setup, new scaffolds included; the measures' tests need no key.
  - **`guard:platform-drift`** (`optIns.platformDrift`): `config/platform.json` declares the rulesets "Protect main", "Protect release tags" and, on cloudflare-supabase, "Protect production". Each pull request's check compares them with the host's, read-only. A difference fails, and so does "couldn't read". In a public repository the output says only that they differ.
  - **What a token can't see is checked by hand:** who may bypass a ruleset, workflow permissions, environments, who can write. The file's `byHand` list holds each one's date. Over 92 days old, it warns in the check and fails in Health and at Release. **status-report** lists it.
  - **Health keeps settings in an issue of their own** (cloudflare-supabase), labelled `platform-settings`, so they never hide an outage.
  - **`scripts/measures.mjs`** (cloudflare-supabase) works out five delivery measures, based on DORA's, and the full check's median duration, over 90 days, from tags, history and the issues the owner labelled `incident`. Each figure has its count, or "no data", or "couldn't read". The standard's definitions changed to match; its "Rework" is now "Work sent back".
  - **Only the newest playbook release is supported.** **status-report** says when a project has been behind for more than 90 days.
  - **When tagging a Release failed,** the runbook and the **release** skill now tag the Release's own merge commit. The tip of `production` may be a later data push.
  - **A wrong claim is gone:** the workflows pin the runtime. No stack ever shipped a `.node-version` file.
  - **After upgrading** with `playbook-drift.mjs --apply`:
    1. Nothing in this item is required now. The next major release requires `platformDrift`.
    2. **To turn it on,** follow the last setup step in the stack's `skills/new-project.md`, "Turn on the comparison of these settings". Start the file with `node scripts/playbook-drift.mjs --playbook <dir> --seed config/platform.json`. Older setup steps didn't restrict deleting `main`: add that to "Protect main". Give `.github/CODEOWNERS` a line for `config/platform.json` and for each new script (`scripts/measures.mjs` too, on cloudflare-supabase).
    3. On cloudflare-supabase, make the label once with `gh label create incident`, and the owner puts it on each past incident's issue: one without it isn't counted. Then run `git fetch origin --tags && GH_TOKEN=$(gh auth token) node scripts/measures.mjs`.

- **The documented contract is true, and the code is scanned (ADR-0004 rules 7 to 10).** Two more guards, both off in an upgraded project until it sets their keys. New scaffolds start with them on.
  - **`guard:contract-examples`** (`optIns.contractExamples`; cloudflare-supabase and python-service): every documented request body, success and error in `docs/api/openapi.json` has an example, and every example fits its own schema. agent-bot serves no public endpoint, so it has no such guard.
  - **`guard:static-analysis`** (`optIns.staticAnalysis`): Check runs a pinned analyzer, Semgrep, with 19 rules of the playbook's own. A finding fails. So does a file it couldn't read, or a suppression with no reason; the pull request's summary names every new suppression. It runs in CI before anything that loads the project's own code, the playbook's direct guards included: Check's order changed for that. It installs only exact, hashed, prebuilt packages at least 14 days old, and the scan itself contacts nobody. It adds about a minute to a run. The owner approved the supplier for this use only: `docs/research/2026-12-30-semgrep-supplier-assessment.md` in the playbook's repository.
  - **A standard for events and webhooks**, `core/engineering/events-and-webhooks.md`: delivery, event IDs and versions, signatures, changing secrets, and the hostile cases to test. **code-review** and **security-assessment** load it, and **independent-review** points to it.
  - **A map of the secure development practices** in NIST's framework, `core/security/ssdf-map.md`: which rule here covers each, and what isn't covered.
  - **New projects get a `SECURITY.md`** that says how to report a hole in private. On cloudflare-supabase, the smoke test checks the live site's security headers.
  - **After upgrading** with `playbook-drift.mjs --apply`:
    1. If you edited `.github/workflows/ci.yml`, merge the new version: the new order (the age step, the three code scan steps, then the direct guards) and each `!cancelled()` are the parts that matter. Then regenerate the SBOM (`node scripts/sbom.mjs`; python-service: `python3 scripts/sbom.py`), which lists the workflow's new action.
    2. Nothing else in this item is required. The next steps turn the two guards on, now or before the next major release (`<dir>` is the playbook's folder for your stack).
    3. **The examples** (not agent-bot; needs `openApi`). Run the check with `"contractExamples": true` in `.playbook.json`'s `optIns`. It names each missing or wrong example. Write them in `docs/api/openapi.json`, with no real personal data.
    4. **The scan** (needs `dependencyGuard`). Add a row for Semgrep to `docs/architecture/tech-stack.md`, and the risk of its packages to `docs/security/risk-register.md`, under your next free ID; the templates in `<dir>` show both (R-03 there). The guard compares `ci.yml` with the playbook's: a job-wide `env`, `defaults` or `container` of your own moves to the step that needs it, and no other job in any workflow may be called `check` (Health's job is now `health`). Set `"staticAnalysis": true`. To see its findings before you push, run `node scripts/static-analysis.mjs --scan` (python-service: `python3 scripts/static_analysis.py --scan`) with Python 3.12. Fix each, or keep the line with a reason: `docs/architecture/ci-cd.md` shows how.
    5. **The owner's review.** Give `.github/CODEOWNERS` a line for each new script, and for `tools/sast/`. The check names any missing.
    6. Optional: `node scripts/playbook-drift.mjs --playbook <dir> --seed SECURITY.md`, then switch on private vulnerability reporting in the repository's settings.
    7. Optional, cloudflare-supabase: your own `scripts/smoke.mjs` isn't changed by an upgrade. Add `import { missingHeaders } from "./site-headers.mjs";` at the top. After each page opens, with `r` its response, add `const missing = missingHeaders(await r.allHeaders()); if (missing.length) await fail(`${path}: missing or weakened header: ${missing.join("; ")}`);`. For an admin page, pass `{ admin: true }` too.

- **The architecture is declared and checked (ADR-0004 rules 1 to 6).** Two new guards, both off in an upgraded project until it sets their keys. New scaffolds start with them on.
  - **`guard:layers`** (`optIns.layers`): `config/architecture.json` lists the parts of the code, what each may import, and the names it may not use. Every code file belongs to exactly one part. A forbidden import or name fails with its line, and `docs/architecture/overview.md` must name every part. It doesn't read scripts inside HTML or component files. It keeps honest code tidy; it isn't a security boundary.
  - **`guard:tech-stack`** (`optIns.techStack`): `docs/architecture/tech-stack.md` now covers platforms and runtimes too, and each row says its ring (Adopt, Trial or Hold), its review date and its exit cost.
  - **Decisions come back.** The ADR template has "Revisit when" and "Review by". A date that has passed, or is within 14 days, warns in the check and never blocks anything; `node scripts/review-dates.mjs` (python-service: `python3 scripts/review_dates.py`) lists them. Two statuses are added: Rejected, and Deprecated (built, still in force, not for new work).
  - **Quality is ranked.** The charter template asks for three to five qualities in order, and a requirement can hold a scenario with a number (`QAS-01`). The new standard is `core/process/quality-attributes.md`. The architecture reviewer judges a design against that order.
  - **A docs-only pull request runs every guard that reads the docs**, the interface document's included. Before, it ran two.
  - **Both guards arrive off**, and the next major release requires them. A project can roll its upgrade back: `core/process/playbook-versions.md` has the steps, and the self-test runs them on every stack.
  - **After upgrading** with `playbook-drift.mjs --apply`, nothing is required. To turn the two guards on, now or before the next major release (`<dir>` is the playbook's folder for your stack):
    1. **The declared parts.** Run `node scripts/playbook-drift.mjs --playbook <dir> --seed config/architecture.json` and change the parts to match your code. Name each one in `docs/architecture/overview.md`.
    2. **The technologies.** Add the columns Ring, Review by and Exit cost to `docs/architecture/tech-stack.md`, and a row for each platform and runtime. The template in `<dir>` shows them. No such page yet: start it with `--seed docs/architecture/tech-stack.md`.
    3. **The owner's review.** Give `.github/CODEOWNERS` a line for `config/architecture.json`, the layers script and the review dates script. The check names any missing.
    4. Set `"layers": true` and `"techStack": true` in `.playbook.json`'s `optIns`, and run the check.
- **Standards for features that call a model, expiring release toggles and property tests (ADR-0002 rules 4, 6, 7 and 8).**
  - **New standard: `core/engineering/ai-features.md`.** Eight points a pull request answers when a feature calls an AI model: a versioned model and prompt, an evaluation set with hostile inputs, untrusted input and output, no secrets in a prompt, least access, a person's yes, caps, and a kill switch. `guard:secrets` now also finds AI suppliers' keys in the known `sk-…` and `hf_…` formats, not every supplier's.
  - **Release toggles expire.** With the new `flags` opt-in, `guard:dated` reads `docs/flags.md`: it warns from 14 days before a toggle's date, then Health and Release fail and name the toggle and its owner. On stacks with neither, it only warns. The file is a control file, so the owner approves a new date. The template is `docs/templates/flags.md`.
  - **The risk register's reader is stricter.** A row, or a second table, written without its leading `|`, a table in a quote or in HTML, or a section whose end can't be told (an unclosed comment, a code block in a list) now fails instead of being skipped. Your code host shows such a row, so a Critical could stand in the register without stopping a Release.
  - **Code review** asks for a refactor in its own pull request, treats a feature that calls a model as high risk, and asks for property tests on a parser of untrusted input. No project gets a mutation tool or a new dependency.
  - **After upgrading** with `playbook-drift.mjs --apply`:
    1. If `guard:secrets` now names a key, revoke that key at its supplier first, then remove it from the repository.
    2. If the check or a Release now says a row of the register has no leading `|`, add it, and leave a blank line between the table and any text. If it names HTML, a code block or a comment in the register's section, move that out of the section.
    3. If you use release toggles: copy `docs/templates/flags.md` to `docs/flags.md`, list it in `docs/README.md`, fill it in, give `/docs/flags.md` a line with your login in `.github/CODEOWNERS`, and set `"flags": true` in `.playbook.json`'s `optIns`. It isn't required in v4.x.
    4. If you already have a `docs/flags.md` of your own, nothing reads it until you set the key. Its table then needs a `## Toggles` heading and the columns Toggle, Owner and Expires.
- **The agent's own settings now hold limits (ADR-0002 rules 2 and 3).** A project gets settings for the platform whose agents work in it, chosen with the scaffold's new `--ai claude|codex|generic` (default `claude`). With Claude Code, an agent can't read `.env` files or private keys or change its own settings; it asks before a deploy, a database push, starting a release or using a connection named `production`; and its shell commands run in a sandbox that reaches the hosts the check needs and hides the usual sign-ins. With Codex, it asks before the same commands and works without a network. These catch mistakes; they aren't a security boundary. `adapters/ai/<platform>/README.md` says where they apply, where they don't, and how to make an unattended run refuse instead of wait.
  - **`guard:agent-limits`** fails when the settings lose a limit, and prints what to add. The check's summary lists every way a project's settings differ from the playbook's, every other agent settings file in the repository, and every connection in `.mcp.json`. The settings, `.mcp.json` and `AGENTS.md` are control files, so the owner reviews a change to them.
  - **The upgrade script** also offers the AI adapter's files, but only once the project asks for them. It keeps a settings file you already have. It names a file it couldn't write and goes on.
  - **After upgrading** with `playbook-drift.mjs --apply`. Nothing changes for your agents until you do this. `agentLimits` isn't required in v4.x, so take it when you're ready:
    1. In `.playbook.json`, check that `adapters.ai` names the platform you use (`claude`, `codex` or `generic`), and that `controlFiles` is on.
    2. Add the lines for `.claude/`, `.codex/`, `.mcp.json`, `AGENTS.md` and the guard's script to `.github/CODEOWNERS`, with your own login. The check names any that is missing.
    3. **Before the settings arrive, prepare each computer** ("Set up each computer" on the Claude page). On Linux, install `bubblewrap` and `socat` first: Claude Code won't start in the project without them. For Codex, trust the project.
    4. Set `"agentLimits": true` in `optIns` and run `--apply` again. The settings arrive now. If the output says a file couldn't be written, an agent isn't allowed to change its own limits: run `--apply` yourself, in your own terminal.
    5. Run the check. If you had your own settings file, it prints what to add. Paste that in yourself: the agent may not edit that file.
    6. Try the probe on the platform's page in a new session. `gh` and other tools that need a hidden sign-in stop working inside the sandbox; the page also says how to turn the sandbox off on one computer.

- **A pull request's check can no longer shrink by accident.** `scripts/check-scope.sh` piped the list of changed files into a search that stops at its first match. Now and then the writer then failed, and the script read that as "only documentation changed": the required check went green without running the code's tests. The longer the list, the likelier. The script no longer uses a pipe, and anything but a clean "no match" runs everything. The playbook's own Check had the same fault.
  - **After upgrading:** nothing by hand. The pull request's base decides which script runs, so the fix works from the pull request after the upgrade. If a past pull request changed code and its Check summary shows only the docs guards, run Check by hand on `main` (Actions → Check → Run workflow).

- **Production is switched on for one job, and really off afterwards (ADR-0002 rule 1).** The **release**, **apply-migration** and **production-incident** skills now start with the switch and end with it: the owner stops other agent threads and scheduled agent tasks, switches production on for one session and one piece of work, says yes to each action, and then disconnects it at the account or revokes the credential. That is checked from the session, any thread opened before or messaged meanwhile, and a fresh one, and recorded. An unattended session never has it. A new playbook guard, `guard:production-switch`, keeps those steps in the skills. Each stack's page says how a supplier limits a connection to staging or to reading, or that it can't.
  - **A read-only production connection may stay on**, where the supplier itself refuses writes. Any session can then read users' data; what it returns is untrusted.
  - **An agent that works under your own code-host account is a High risk** you accept for at most 30 days at a time. The setup steps have the row to paste. `guard:dated` now covers every accepted risk's expiry: it warns in the check from 14 days before, and after the date Health fails (and opens its issue) and Release refuses, except for a commit released before. A register that can't be read fails Health too.
  - **status-report** shows production as on, off or not checked, that acceptance and its date, hand checks past their date, reviews that are missing or owed, and branches with no commit for two working days.
  - **After upgrading:** if `--apply` reports a conflict in `scripts/risk-gate.mjs`, settle it before anything else: `ops-check.mjs` needs its new function. On cloudflare-supabase, renew or fix each accepted risk that is past its date or has none under Expires, a Medium or Low too, and correct any status that isn't on the register's list, or Health and Release fail. Install the new `.skill` files. Then, if agents can reach your production database, follow the stack page's "Production access" (cloudflare-supabase) or new-project page, Day 1: make the connection that can change production one you create for a job and delete after it. If your agent works under your own account, add the risk-register row from that page.

- **You can check a `.skill` file before adding it (ADR-0002 rule 10).** `BOOTSTRAP.md` has one command that proves a file was built from `main` by the Release workflow. The playbook's self-test protects that command, keeps the jobs that build release files read-only, and holds the job that attests them to a fixed list of steps. Files from v3.0.0 and earlier have no attestation: `docs/skill-file-sums.sha256` in the playbook's repository lists their SHA-256 sums, for a rollback.
  - **After upgrading:** check the new `.skill` files with that command before you add them.

- **Workflows are harder to turn against the project (ADR-0002 rule 9).** `guard:workflows` now also finds: a workflow it can't fully read; an outside value written straight into a script; a checkout that keeps its token in a job that doesn't push; a job that can prove it is the project (`id-token: write`) without being named, and `write-all`; write access or a secret in a job an outsider can start; an owner check that ignores who re-ran the job; and a Check that lets a pull request choose its own scope script. It only warns while a project excuses the new opt-in `workflowHardening`. New scaffolds start with it on. The three stacks' Check takes `check-scope.sh` from the pull request's base and drops the checkout's token. The script also counts a file moved into the docs as a code change; until now that skipped the full check. The playbook's own workflows are held to the same rules (`guard:own-workflows`), and an AI adapter's change now gets the full self-test.
  - **After upgrading** with `playbook-drift.mjs --apply`:
    1. If you edited `.github/workflows/ci.yml` or `release.yml`, merge the new version: the scope step and `persist-credentials: false` are the parts that matter.
    2. Run the check and read each line that starts `guard:workflows (warning`. Fix it as the CI adapter's table says ("Workflows that are hard to turn against the project"). A job that needs `id-token: write` goes in `idTokenJobs` (`tests/playbook.config.mjs`) or `ID_TOKEN_JOBS` (`tests/playbook_config.py`); add the setting if your file doesn't have it.
    3. With no warning left, set `"workflowHardening": true` in `.playbook.json`'s `optIns`. Like every opt-in it is required from v4.0.0, or excused for up to 90 days: see "Every guard is on in every project" below.

- **Every skill reviewed, two added, and a way to keep doing it (ADR-0008).** Five independent assessors found 128 problems in the 19 skills; the report (`docs/research/2026-12-30-skill-assessment/` in the playbook's repository) has scores, verdicts, benchmark results and what's left.
  - **New: code-review**, which replaces independent-review's diff-only mode. It reads the diff first and then the code around it, so it sees broken callers; it also asks whether a new tool or dependency fits, what the change leaves unused, and what it costs to run. **New: skill-review**, with the standard `core/process/skill-quality.md`, `skills/register.json` and `evals/`.
  - **Production needs a yes, in every text.** production-incident and the three stacks' incident runbooks told an agent to fix or roll back at once. Each now says the owner approves the one named action first. Incidents use SEV1 to SEV3 everywhere.
  - **Security findings stay private in a public repository**: security-assessment, status-report and postmortems keep open Critical and High detail with the owner until it's fixed. security-assessment also covers models and agents.
  - **An Implemented ADR may wait on its check by hand.** The docs guard accepts a requirement marked `Partial (only the check by hand is left)` for Implemented, and still refuses it for Verified.
  - **Quoted descriptions.** 14 of 19 weren't valid YAML, so a strict platform could skip the skill. New guards: `guard:front-matter` and `guard:skill-register`; the check also fails when a skill names a core file its package doesn't carry, uses one code host's own words, or a workflow contradicts a contract.
  - **The sweep checks ADRs against what's built.** It takes a dated snapshot of every part, finds the ADR behind it, and amends, drafts or asks. A merge alone never counts as the owner's approval. **independent-review has a financial role**, which hands over to a finance review skill when there is one.
  - **The sweep's link script** reads titled, reference and encoded links, and exits 1 on a problem.
  - **Production access is the owner's alone to approve, every time.** No agent switches it on or takes a file, an earlier approval or access left on as the go-ahead. **"I'm releasing" now starts a release:** the agent lists what production needs and waits for a yes to that list. A new project's first production steps ask too. A fixed automatic job the owner set up and recorded keeps to its schedule. On agent-bot, `main`'s Run workflow runs production only for the owner, and a `production` environment can make every run wait for their approval. Release also refuses a re-run by anyone but the owner. **apply-migration** now also covers deploying a server function, with its proof and its undo.
  - **independent-review has an architecture role**: is a split needed, who owns each piece of data, which callers break.
  - **Installed skills that are out of date are reported**, by project-playbook and **status-report**.
  - **Smaller fixes:** the router no longer repeats the principles; `docs/plans/` is in the docs standard and new projects' docs guard; the release runbook has every gate and failure the skill has; on the stacks without a Release workflow the owner tags; the link script reads HTML links and `path:line`.
  - **After upgrading** with `playbook-drift.mjs --apply`:
    1. Install the new `.skill` files. Remove any older standalone skill for diff-only review, for closing out an ADR or for writing one: code-review, close-out and adr-review do those jobs.
    2. If you edited `docs/runbooks/incident-response.md`, `live-site-check.md`, `migrations.md` or `release.md`, or `.github/workflows/run.yml` or `release.yml`, merge the new version: the go-ahead before any production change, and the check on who started a run, are the parts that matter.
    3. **If agents can reach your production database:** connect staging and production separately, each limited to its own project, and switch production's off until you release. Remove any connection, command-line login or token that reaches both (cloudflare-supabase: `skills/apply-migration.md` in the adapter).
    4. **On python-service and agent-bot,** in the "Protect release tags" ruleset let your own admin role bypass instead of the bot, because you tag each release.
    5. **On agent-bot,** before the next production run, create the `production` environment (the stack's new-project page, Day 1, step 6) and move every production secret into it from the repository's own secrets. A private repository on the Free plan has no environments. Making runs wait for your approval needs a public repository or an Enterprise plan. In an organization's repository, put the owner's login in `OWNER` in `run.yml`, or every production run is refused. A clock that starts production runs must use the owner's own credential, for the same reason.
    6. A website's staging build setting is now `SITE_ENV`. Your own `scripts/build.mjs` isn't changed by an upgrade, so keep `SL_ENV` until you copy the new one, which reads both: the old script ignores `SITE_ENV` and would build staging as production.
    7. If you keep plans in `docs/plans/`, add `"plans"` to the indexed folders in `tests/playbook.config.mjs` or `tests/playbook_config.py`, and link them from the docs index.
    8. Nothing else is required. Old pull request templates that say "Diff-only review" still work.

- **ADR-0002 (agent limits) is accepted.** It adds requirements REQ-007 and REQ-008, and nothing is built from it yet.
  - **After upgrading** a cloudflare-supabase project: once the upgrade is merged, the owner deletes the Release runs from before it (Actions → Release → the run's menu → Delete). A re-run uses its original workflow, which doesn't check who re-ran it, and GitHub allows a re-run for 30 days. Copy anything you need from a run first: deleting it removes its log.

- **`jpao` understands a project's description in Spanish, French, Portuguese, German and Italian**, not only English, and recommends the same protections for the same risks. It looks for known words; in any other language it asks, unless the text also has an English low-risk word such as "offline". Project files are still read in English only. ADR-0005 is Implemented; ADR-0003 is deferred by the owner.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Every guard is on in every project (ADR-0001 rule 3).** Until now an upgraded project kept each newer guard off until it set a key. Now its check fails and names each key that isn't set and how to set it. A project that isn't ready for one records an exception of up to 90 days. A newly adopted project starts with one for each. `playbook-drift.mjs --seed <path>` starts an optional file from its template.
  - **After upgrading** with `playbook-drift.mjs --apply`:
    1. **Add the files you don't have yet**, each with `node scripts/playbook-drift.mjs --playbook <dir> --seed <path>`: `.github/CODEOWNERS`, `docs/architecture/tech-stack.md`, `docs/api/openapi.json` and, on cloudflare-supabase, `docs/runbooks/backup-and-restore.md`. Fill in what it says is left, and list new pages in `docs/README.md`.
    2. **Run the check.** It names each opt-in that isn't set. For each, do the step below, set the key in `.playbook.json`'s `optIns`, and remove its exception if it had one.
       - `controlFiles: true`: `.github/CODEOWNERS` gives the owner a line for each control file; the check names any missing.
       - `dependencyGuard: true`: each direct dependency has an exact version, a lockfile entry (`npm install`; on Python, `pip-compile --generate-hashes`) and, if you keep `docs/architecture/tech-stack.md`, a row there. Then regenerate the SBOM (`scripts/sbom.*`). The first pull request with a lockfile has every entry's age checked: a version younger than 14 days (30 with an install script) fails.
       - `openApi: true`: `docs/api/openapi.json` describes every interface. The tests name the missing ones they can see. They can't see what only your own jobs call: list it in `internalFunctions`, and hosts built at run time in `outboundHosts`, in `tests/playbook.config.mjs` (python-service: `INTERNAL_ROUTES` and `OUTBOUND_HOSTS` in `tests/playbook_config.py`).
       - cloudflare-supabase, `migrationGuardsFrom`: the number your next migration will have. A later number fails.
       - cloudflare-supabase, `schemaFingerprint: true`: follow `docs/runbooks/migrations.md`, "Turning on the schema fingerprint". Production needs the owner's yes. **Set the key last:** set early, Release refuses.
       - cloudflare-supabase, `productionData: true`: on the free database plan, first add the `backup.nightly-dump` exception, set up the Dump workflow (`docs/runbooks/backup-and-restore.md`), and have `health()` return `lastDumpAt` (the schema fingerprint steps add it). Then, on any plan, do a restore drill and record it in that runbook. Set the key last: set early, Health and Release fail on a project scaffolded more than 92 days ago.
    3. **Not ready for one?** Add an exception and set it up later: `{ "id": "EX-7", "rule": "optIns.openApi", "owner": "<you>", "reason": "Not described yet", "expires": "<a date within 90 days>" }`. When it expires, the project's check fails; it never blocks a Release or a rollback.
    4. An unknown top-level key in `.playbook.json` now fails in every project; before, it only warned in some. Remove it.

- **The repository has a logo.** It sits at the top of the README. Nothing for projects to do after `--apply`.
- **A required check is never skipped for a draft.** The standards said Check skips drafts, and the three stack templates did it with the job's own `if`. GitHub counts a skipped required check as passed, and on a past project that let two pull requests merge with nothing tested. Check now always starts; its first step reads the pull request's draft state from GitHub at that moment and, on a draft, stops there. If it can't read the state, it tests. `tests/workflows.test.mjs` and `tests/test_workflows.py` now fail if the job gains any other condition or a `needs:`, if the first step differs from the playbook's, or if a step doesn't wait on it. A draft's run still ends green without testing, so turn auto-merge on only after the ready run has started. A push to a draft costs about one billed minute instead of none.
- **A redirect is checked before it is followed.** The standards said an address is "checked again after redirects", which is after the request has gone out. The agent-bot template's fetch did the same; it now refuses the redirect without requesting it, with a test.
  - **After upgrading** with `playbook-drift.mjs --apply`:
    1. Read the new `.github/workflows/ci.yml`. If you kept your own Check workflow, move its draft condition out of the job's `if` and into the first step, as the template does, and give that job both `contents: read` and `pull-requests: read` (a job's own permissions replace the workflow's, so without the first the checkout fails).
    2. If a step of your own was added to Check, give it `if: steps.draft.outputs.draft != 'true'`; your own conditions go after it, joined by `&&`. The guard test names any that lack it.
    3. If your code fetches addresses from outside, check that each redirect is refused before it is requested. Agent-bot projects own `src/bot.mjs`, so copy the new `realFetch` from the template.

- **A README anyone can start from.** It opens with a five-minute `jpao init` walk-through: what each tier means, with real file counts. It explains the three ideas behind the playbook, then a "where to go next" table for each goal (protect a repo, start an app, use Claude or another agent, make it your own). The full skill list and repository map move into collapsible sections.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **ADR-0006 and ADR-0007 closed out as Implemented.** Checklist E (download `jpao`, verify it, install, protect a real repository, undo) is the hand check that makes them Verified after the first `jpao` release. The delivery record has today's follow-ups, the English-only description limit (REQ-005 AC-4) and its open question.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Dependency updates.** The engine moves to `sha2` 0.11 (hex encoding written out, since the new digest type has no hex formatting) and `cc` 1.15. The installer moves to bubbletea 1.3.11 and lipgloss 1.1.1, keeping `x/ansi` at 0.10.1, the version they require: 0.12 breaks the terminal library they use. Dependabot no longer proposes `x/ansi` minor releases ahead of them. Recorded results and every test are unchanged.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **ADR-0005 accepted** as built and amended by ADR-0006 and ADR-0007, with its four owner decisions taken as recommended. REQ-005 records evidence for each criterion: 11 of 14 Met, AC-4 and AC-10 Partial, AC-14 waiting on checklist D.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **One copy of each shared template.** The 137 identical template files across the three stack adapters (48 paths, plus the risk register, which was also copied to two paths) now live once in `adapters/common/templates/`, and the scaffold in `adapters/common/scaffold.mjs`. Each stack's `files.json` points there. Every stack scaffolds byte-for-byte what it did before, and projects on v3.0.0 upgrade with their own `playbook-drift.mjs` unchanged. `scripts/validate.py` now fails on a duplicated stack template or an unused shared one, replacing the "change them together" checks.
- **Baseline cleanup.** Removed the stopped Keychain research and the 2026-12-18 handoff (it described the retired signing flow). Dependabot now also keeps the Rust engine's crates and the Go installer's modules current. The Definition of Success, `core/validation.md` and the delivery record (ADR numbers 0002 to 0004 stay reserved for Releases B to D) are up to date.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes. Their `.playbook.json` records the new `src` of shared files; nothing a project contains changes.

- **Fingerprint SQL guard no longer flaky.** `scripts/test-fingerprint-sql.sh` checks the ledger error with a here-string instead of `echo | grep -q`, which failed under `pipefail` when `grep` closed the pipe early. The fix itself shipped in #52; this records it.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Consistency sweep after the Rust switch.** The README's repository table, AGENTS.md, CONTRIBUTING.md and the delivery record name `engine/`, `terminal/`, ADR-0006 and ADR-0007 and the new known limits. ADR-0005 has a dated note pointing to them. New self-test guards: W-13 (current guides don't describe owner signing or the Python engine) and W-14 (the README's repository table names every top-level folder).
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **One `jpao` program, no Python needed (ADR-0006 stage 2).** Releases publish `jpao` for Linux and macOS (x86-64 and ARM): the installer screens with the Rust engine built in. `jpao init` at a terminal opens the screens; every other use runs the engine, so agents and scripts use the same download. Each binary is attested by the release workflow, and each native build runs the full suite before publication. The Python engine (`scripts/portable/`, `jpao.pyz`) is removed; its results for 140 cases are kept in `engine/tests/reference.json` and checked on every change. `./jpao` in a checkout now builds the engine with Rust. The project-side checker (`.playbook/check.py`) and its workflow are unchanged and moved to `engine/templates/`.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes. To install or upgrade a portable project, download `jpao` from the release in place of `jpao.pyz`.

- **Rust Playbook Engine (ADR-0006 revised).** `engine/` now builds `jpao`, a Rust port of the whole engine with the same commands, flags, JSON output, exit codes and receipt format: discovery, plans, installs, resume and rollback, status with `--evidence`, and GitHub protections. It gives the same results as the Python engine on the comparison suite and passes the command-line suite. The signing-era Rust code (signed transactions, the owner drill and its GitHub transport) is removed. The Terminal Installer still uses the Python engine until the switch.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Simple installation, no signing keys (ADR-0007 revised).** Preview, then `--approve PLAN_ID` installs: no signing key, second computer or administrator. The engine keeps a private recovery receipt in `~/.jpao/receipts/` automatically, so `--receipt` is optional. GitHub protections use your GitHub sign-in (`GH_TOKEN`) and keep the engine's read-back checks. Release evidence is your own reviewed record (`status --evidence FILE`), and the release decision is a protected `production` environment. Removed: `--authorization`, `--supplier`, `--proof`, `--proof-sha256`, `--scan`, `--release-authorization`, the `/etc/jpao` trust keys and `jpao owner`. The Terminal Installer offers Install, Review files and Cancel. The Keychain evaluation is stopped.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes. Portable installs that kept signed evidence files rewrite them as plain JSON for `--evidence`; existing receipts still work for `resume` and `rollback`.

- **Engineering handoff.** Recorded the Phase 4E checkpoint and the macOS Keychain evaluation plan.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Owner verification guidance.** The Terminal Installer keeps missing-key setup in the review flow and explains when a recovery receipt exists.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Guided Terminal Installer approval.** The installer prepares private recovery storage and guides owners through short-lived signing on a separate machine.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Opt-in Rust owner drill.** Added a separately built GitHub sandbox command with signed approvals, a stop file and redacted results. Production remains on Python.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust host review.** Hardened the offline GitHub enforcement drill against replay and added security regression coverage. Production remains on Python.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust GitHub transport.** Added offline validation of bounded GitHub requests and responses. Production remains on Python.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust host enforcement drills.** Verify signed producer evidence, scoped ruleset creation and recovery after a lost response in offline tests. Production stays on Python.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust host inspection.** Exercise signed supplier access and GitHub branch protections in offline fixtures. Production remains on Python.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust runner verification.** Added an administrator preflight and process termination recovery drills. Production remains on Python.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust test dependencies.** Removed the unused RSA dependency affected by GHSA-c38w-74pg-36hr from the Playbook Engine lockfile. Ed25519 verification remains enabled.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust recovery hardening.** Test trust checks, durable journal publication, concurrent edits and recovery with the original Python engine. Production behavior is unchanged.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust Security and Recovery fixtures.** Exercise signed local writes, interrupted installation recovery and rollback in isolated tests. Production remains on Python.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Read-only Rust planning and diagnostics.** Added local previews for installation, promotion and upgrade, plus check, status and doctor reports. Production remains on Python.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust repository discovery.** Added a read-only development command for stack detection, Unicode assessment and installed profile discovery. Python remains the production Playbook Engine.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Rust migration begins.** Added a standalone, read-only Playbook Engine assessment component and reference fixtures. Tightened the security and recovery gates in ADR-0006.
  - **After upgrading** with `playbook-drift.mjs --apply`, no action is required. The production entry points still use Python.

- **Playbook Engine migration.** ADR-0006 records the decision to migrate the Playbook Engine, including Security and Recovery, to Rust. The Go Terminal Installer and existing Standards and Contracts stay in place.
  - **After upgrading** with `playbook-drift.mjs --apply`, no project changes or Rust installation are required.
- **Native terminal installer.** Added an optional keyboard wizard for discovery, tier selection, plan review and signed initialization.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing projects need no changes.

- **Adapter security and integrity.** The Python service assigns request IDs. Workflow guards scan npm options in one pass. Both JavaScript stacks validate registry package names, encode the entire name and inventory static CDN tags with a quote-aware reader. Database checks compare function names literally.
  - **After upgrading** with `playbook-drift.mjs --apply`, run the updated workflow guards and regenerate and review the SBOM in JavaScript projects. Python projects must update their project-owned `src/service/app.py`, tests and API documentation by hand if they forward incoming request IDs. Use the new template as a reference. Clients should use the response ID for log correlation.

- **Portable verification (REQ-005).** Pass signer records and detached signatures to OpenSSH through anonymous pipes. The verifier creates no temporary copies.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing stack projects need no action. Portable users should refresh pending previews and signatures with the new bundle. Existing trust keys remain valid.

- **Portable security controls (REQ-005).** Verify signed decisions and independent scan reports, check risk and branch protections, preserve file modes and write private recovery audits. Attest release assets before publication.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing stack projects need no action. Portable users should follow BOOTSTRAP.md to provision trusted public keys, preview the upgrade, add Status to older risk tables and collect fresh evidence.

- **Portable initialization (REQ-005).** Preview Foundation, Moderate or Advanced from a description or repository. The offline CLI installs common checks without an application scaffold. GitHub CI is optional and host rules need a separate approval. The release includes the portable bundle and digest.
  - **After upgrading** with `playbook-drift.mjs --apply`, existing stack projects need no changes. Keep their own upgrade flow. Use the new entry point for uninitialized targets.

- **ADR-0004 is accepted.** It decides how the architecture is checked, how platform settings are compared and how delivery is measured (REQ-009 to REQ-011). Documentation only: nothing is built yet. **After upgrading** with `playbook-drift.mjs --apply`, no action is required.

- **Proposed ADR-0005** documents project-independent initialization, protection tiers and how to verify them. Documentation only. **After upgrading** with `playbook-drift.mjs --apply`, no action is required for this proposal.

- **One OpenAPI document for every interface, with a local page to read it** (api-design rule 10, new):
  - **New seeded `docs/api/openapi.json`** (OpenAPI 3.1) in every stack: each operation the project serves, tagged `external` (anyone outside may call it) or `internal` (only the system's own parts, with a credential), with its errors; and `x-outbound`, each outside API the project calls, with its purpose and its own docs. The templates describe what they ship:
    - cloudflare-supabase: `health()`;
    - python-service: `/health` and `/api/items`;
    - agent-bot: its allowlisted feed.
  - **`guard:openapi`** (`tests/openapi.test.mjs`, `tests/test_openapi.py`), from the new `optIns.openApi`, checks the document both ways against the code, so an interface missing from it fails, and so does one it lists that the code no longer has.
    - It reads, on cloudflare-supabase:
      - `publicFunctions` and `signedInFunctions` as external RPC, and the new `internalFunctions` as internal;
      - each edge function, documented with whatever methods it answers, on `/functions/v1/<name>` or under it;
      - the https hosts written in the edge code (comments aside; every `.js`/`.ts` variant), plus the new `outboundHosts` for names built at run time.
    - On python-service:
      - every route in `src/service/app.py`, read from its syntax tree: `path` and `method` compared with strings in either order, `in (…)` tuples, and/or. Any other test of `path` (`startswith`, a regex) fails with its line, so no route is missed in silence;
      - the new `INTERNAL_ROUTES`; a name there that matches no route fails;
      - outside hosts in the code's strings (comments and docstrings aside), plus the new `OUTBOUND_HOSTS`.
    - On agent-bot: the allowlist in `config/sources.json`.
    - The document's own rules (`scripts/openapi.mjs`):
      - 3.1, a unique `operationId` and a summary, exactly one audience tag;
      - a success and an error response (`2XX`-style ranges count);
      - an internal operation behind a security scheme in every requirement: an empty `{}` means anyone, so it fails;
      - `x-outbound` hosts that are bare (a leading `*.` allowed), listed once, with https docs.
    - Not modelled yet: tables and views reachable at `/rest/v1/<table>`, and functions reachable through a grant to `public`.
  - **New synced `scripts/api-docs.mjs`:** `node scripts/api-docs.mjs` (`npm run api-docs` on the Node stacks) serves the document with Swagger UI at `http://127.0.0.1:8088`.
    - It listens on 127.0.0.1 only and answers only requests addressed to `127.0.0.1` or `localhost` (421 otherwise), so a web page can't read the document through a name rebound to this machine.
    - It serves under a strict Content-Security-Policy, with no CDN.
    - "Try it out" is off unless `--try`, which allows only the document's own https servers and a service on this machine, never one marked `"x-production": true`. The cloudflare-supabase template lists staging first and marks production.
    - Swagger UI comes from the synced lockfile `tools/api-docs/` (`swagger-ui-dist` 5.35.1, installed with `npm ci --prefix tools/api-docs --ignore-scripts`). Its dependency `@scarf/scarf` has an install script (usage reporting) that never runs: the synced `tools/api-docs/.npmrc` sets `ignore-scripts=true` even when the flag is forgotten.
    - python-service's `guard:dependencies` and SBOM now cover `tools/*/` npm lockfiles too, as the Node stacks' already do.

- **A consistency sweep after v3.0.0 (wording, and one new check):**
  - **Brought up to date with v3.0.0:**
    - each stack's tech-stack page: the browser lockfile, backups, monitoring, the runner, the test time limit;
    - the CI adapter's workflow table: Release's inputs, `pick`'s gate, Health's checks, the new Dump row and why Dump is the one GitHub schedule;
    - the release skill's run and its messages: the gate, the ledger, overdue checks;
    - the README and how-it-works: what Release refuses, and the Dump workflow.
  - **Release no longer names an `allow_older_data` input it doesn't have.** Fixed in the CI adapter's table, the release skill's contract and the how-it-works example. `guard:wrong-claims` (W-10) now also reads the CI adapter's Release row.
  - **`core/README.md` and the project-playbook skill now list the two new standards:** data evolution, and backup and restore. `scripts/validate.py` now fails a standard missing from either.
  - **`SECURITY.md`** points to `core/security/security-baseline.md`.
  - **`guard:upgrade` works right after a release:**
    - Its conflict case now edits a line before a block this version inserts, in whichever synced file inserts one. It says so when no file does, which is the case just after a release; before, it assumed `ci.yml` changed and failed.
    - Its fixture migrations follow the migration guards when the project from the last release is already under them.

  **After upgrading:** `playbook-drift.mjs --apply` regenerates the SBOM, which now lists `tools/api-docs/`. The guard is one of those every project now sets: see "Every guard is on in every project" above.

- **Rolling back works, and a new project's first Release can pass (Cloudflare and agent-bot stacks).** Release refused an older commit unless `smoke.yml` had tested it, but a normal Release tests staging in its own job, so the documented rollback failed. A commit that production really shipped is now accepted; a version tag on some other commit isn't enough. The smoke test waited for a commit id that the starter build never wrote; `build.mjs --site` now writes it, and the starter no longer checks an `/about/` page it doesn't have. A failed Smoke test run opens an issue and a pass closes it; a failure inside Release shows in that run. Started by hand, the production smoke test now checks production's own commit. The bot's rollback steps tested with the kill switch on, which stops every run and still ends green.
  - **After upgrading** with `playbook-drift.mjs --apply`:
    1. `release.yml` and `smoke.yml` upgrade themselves. Nothing to do for the rollback.
    2. If your Release's smoke test has already passed, leave `scripts/smoke.mjs` and `scripts/build.mjs` alone: they're yours, and your two values already agree. If it stops at "still serving … not …", copy only `builtCommit()` with its import and the lines in `--site` that use it, and `revOf` in `scripts/smoke.mjs`. The rest of both files is your settings.
    3. Agent-bot projects: use the new rollback steps in the stack adapter's release page.

## v3.0.0

Release A of ADR-0001: every claim the playbook makes is enforced by a guard that ships or marked as review. This release adds opt-in guards for control files, the database, backups, dependencies and tests, a release gate on the risk register, and Health that fails loud. Major, because two items below ask every project to act by hand (the risk register before the next Release, and the SBOM once).

- **Release A, part 1 (ADR-0001 rules 1 and 2): every "Enforced by" names a guard that ships, or says review.**
  - **Guard IDs:** each guard test is named for its ID (`guard:secrets: …`; in Python, `test_guard_secrets…`).
  - **Two registries:**
    - each stack's `adapter.json` maps every ID to the synced file that runs it, or to `none` with a reason from a fixed list; the new `schemas/adapter.schema.json` checks it;
    - `index.json` lists the playbook's own guards, and each prints its ID when it runs.
  - **`scripts/validate.py` fails when:**
    - an "Enforced by" in `core/` or in a stack's seeded ADR starts any other way;
    - a statement cites an unregistered ID;
    - a registered file has no test named for its ID;
    - a never-`none` guard is set to `none`.

    The grammar is in `core/validation.md`, "Writing a new guard test". `scripts/test_guards.py` holds its fixtures.
  - **The secret guard ships in every stack:** `tests/secrets.test.mjs` on the Node stacks, `tests/test_baseline.py` on Python. It skips `.venv` and is tested with a planted key. It moved out of `baseline.test.mjs`.
  - **The agent-bot's safety guards** move into a synced `tests/guard.test.mjs`. `tests/bot.test.mjs` (the project's) keeps the run tests.
  - **Wrong claims fixed:**
    - W-3 and W-4: the secret guard is cited by ID, and the `security.test` / `site.test` references are gone;
    - W-6: the layer guard runs only where an architecture ADR names one;
    - W-7: CDN integrity is review;
    - W-8: Health doesn't keep staging awake;
    - W-9: OWASP Top 10:2025 and ASVS 5.0, with the edition named on every risk-register ID;
    - W-10: the Release input `allow_older_data`, which never existed, is gone from the release runbook and skill.

    `guard:wrong-claims` keeps them fixed.
  - **New selftest steps:** `guard:guard-checks`, `guard:wrong-claims` and `guard:trace` (this repository's ADRs trace to their requirements), all in `--quick` too.

- **Release A, part 2 (ADR-0001 rules 3 and 11): opt-ins that only go up, and control files only the owner approves.**
  - **Opt-ins:**
    - `.playbook.json` gains `optIns`: `controlFiles`, `migrationGuardsFrom`, `schemaFingerprint`, `productionData`, `dependencyGuard`;
    - `project.schema.json` now rejects unknown keys, at the top level too;
    - a guard a release adds stays off in an upgraded project until its key is set, and a new scaffold sets every key that applies to its stack.
  - **New guard `guard:opt-in`** (`tests/opt-in.test.mjs`; Python `tests/test_opt_in.py`; logic in the synced `scripts/playbook-guards.mjs` / `playbook_guards.py`). It fails on:
    - an unknown or misspelled opt-in, or a wrong type;
    - an unknown top-level key, once the project has `optIns` (before that, a warning, so no upgrade needs a hand fix);
    - an opt-in left `false` without a live exception;
    - an exception for an opt-in lasting more than 90 days;
    - against the pull request's base: a key that was on, removed or turned off, without such an exception; `migrationGuardsFrom` raised; `optIns` or `.playbook.json` deleted.

    A base that is set but can't be read fails, never passes.
  - **New guard `guard:control-files`:** every control file the stack lists (guards, workflows, the record and guard settings, registry settings, the risk register, migrations, the check script; `package.json` on Node) is owned by the project's owner in `.github/CODEOWNERS`, read the way the code host reads it: comments stripped, and the last matching line wins. A catch-all line doesn't count, and neither does a later line with no owner. It fails once `optIns.controlFiles` is true and warns until then.
  - **CODEOWNERS on every profile**, listing the control files.
  - **The `new-project` steps** add:
    - the agent's own identity;
    - "Protect main" requiring code-owner review, dismissing stale approvals and requiring approval of the last push;
    - a bot-only `v*` tag ruleset;
    - no production or bot secret in the agent's environment;
    - a dated hand check.
  - **The Check workflow:**
    - runs the guards no stack may drop by name (`secrets`, `workflows`, `opt-in`, `control-files`), in one unconditional step, so a project's own check script can't leave them out (`guard:workflows` fails a `ci.yml` that doesn't, or that sets no `PLAYBOOK_BASE`);
    - writes the control files and opt-ins a pull request changes to the job summary;
    - gives the ratchet the pull request's base.
  - **The docs guard** accepts a page the playbook syncs before your docs index lists it.
  - **`guard:workflows`** reads a secret anywhere inside `${{ }}` (and `secrets: inherit`), and no longer mistakes a file named `secrets.test.mjs` for one.
  - **The status report** lists each guard a project still has off.
  - **New selftest step `guard:upgrade`:** a project scaffolded from the last release tag, with an upgrade fixture, upgrades with its own drift script and passes its check with no edit by hand. A project that edited the same line the upgrade changes must be left pending. Check now fetches tags.

- **Release A, part 3 (ADR-0001 rules 4 to 8): the database changes safely, and Release compares the whole schema.**
  - **New standard `core/engineering/data-evolution.md`:** expand, then contract; a contract waits for a later release; undoing one takes a restore; every migration records itself in a ledger; staging and production are compared section by section; only release tags production holds are trusted.
  - **cloudflare-supabase: `db/schema-fingerprint.sql`** (synced, safe to run again) defines `migration_ledger` and `playbook_schema()`, both closed to `anon` and `authenticated`. The fingerprint has sections for functions, tables, row-level security, grants, extensions and the ledger. New scaffolds apply it before `001_foundation.sql`, whose `health(p_token)` returns it only with the database's token (compared by digest).
  - **`scripts/release-check.mjs`:**
    - compares the two databases section by section and names what differs;
    - checks production's ledger against the commit being released (`SHA`): behind fails, and so does a contract migration whose release the commit doesn't contain;
    - trusts a tag only when its commit is on `production`;
    - gains `--pre-apply <file> --db-version N`, which stops a contract applied too early and a fingerprint file the database hasn't caught up with.

    A project with the old one-line fingerprint still passes, and is told the step to opt in. The migration guards read SQL as the database does (strings, comments and dollar-quoted bodies), and count statements inside DO blocks and inside functions a migration creates and then calls.
  - **New guards:**
    - `guard:migration-contract` (`tests/migrations.test.mjs`, rules in the synced `scripts/migration-rules.mjs`): from `optIns.migrationGuardsFrom` on, a migration that may break the previous release needs `-- contract: NNN after vX.Y.Z`, naming an earlier migration that shipped in that release, and every migration ends with its ledger line;
    - `guard:rls`: tables get row-level security in the file that makes them; no policy off `allowedPolicies` in `tests/playbook.config.mjs`; views run as the caller; materialized views are revoked from the public roles. Baseline rule 3 now cites it;
    - `guard:fingerprint` and `guard:ledger` (`tests/release-check.test.mjs`): the comparison and the ledger rules, proved on fixtures;
    - `guard:fingerprint-sql` (a selftest step): the file on a real Postgres 16, twice, with its grants checked. Check installs Postgres and requires the step when the database templates change.

    The other stacks map these guards to `none: "no database"`.
  - **Release passes `SHA` to the database check**, and `guard:workflows` fails a `release.yml` that doesn't.
  - **The apply-migration and new-project steps:** apply the fingerprint file first, run the pre-apply check, and keep only the health token's digest in the database. W-12, the old fingerprint formula, is gone (`guard:wrong-claims`).
  - **Control files** add `db/schema-fingerprint.sql`, `scripts/migration-rules.mjs` and `scripts/release-check.mjs` (and their CODEOWNERS lines).

- **Release A, part 4 (ADR-0001 rules 7 and 12): backups that can be restored, a monitor that fails loud, and dated guards that warn first.**
  - **New standard `core/runbooks/backup-and-restore.md`:**
    - every project states an RPO and an RTO;
    - the platform's backups come first;
    - without them, a nightly encrypted dump is an exception, whose time is recorded only after the upload is confirmed;
    - Health opens an issue when that time is over 26 hours old;
    - a restore drill into a throwaway database at least every 92 days.
  - **cloudflare-supabase:**
    - **New `Dump` workflow (synced)**, running only when `DUMP_BUCKET` is set:
      - dumps the roles, schema and data, piped straight into `gpg --encrypt` to an offline key's public half;
      - uploads to one S3-compatible bucket with `curl --aws-sigv4`, so no new dependency;
      - confirms the object's size, then writes `settings.last_dump_at`;
      - runs on `ubuntu-24.04` (ubuntu-slim stops jobs at 15 minutes);
      - opens, or comments on, a `backup` issue if it fails. Health closes only `health` issues, so a failed backup stays open.
    - **A new seeded runbook `docs/runbooks/backup-and-restore.md`** covers the setup, the drill and the `Last restore drill:` line.
    - **New synced `scripts/ops-check.mjs`**, run by Health (`--health`) and Release (`--release`):
      - dated items: each exception's expiry, and the restore drill under `optIns.productionData`, due 92 days after the last one or after the scaffold date (with neither, it's due now; a date that isn't one, or is in the future, fails Health);
      - the dump's freshness, read through `health()` with the token.
    - **Health fails loud:**
      - every step has a limit below the job's;
      - a check that hangs says "timed out after N minutes";
      - the issue step runs `if: always()`;
      - `health.mjs` times out each fetch (new scaffolds; it's a seed file).
    - **Release fails on a past-due dated guard**, except for a commit released before (a trusted tag's released commit), where it only warns in the run summary.
    - **New scaffolds' `health()` returns `lastDumpAt`** with the token.
    - **`release-check.mjs --pre-apply` gains `--dump-at` and `--session-start`:** under the exception, a contract whose dump is older than the apply session stops.
  - **New guards:**
    - `guard:dated` (warns in the check from 14 days ahead, never fails there);
    - `guard:drill-date`, `guard:dump-freshness` and `guard:health-fails-loud` (`tests/dated.test.mjs`, with dry runs against a hanging server, a stale dump and a missing one);
    - `guard:workflows` adds Health's limits and issue step, the Dump workflow's encryption and its order of upload, confirm and record, and Release's dated step.

    On agent-bot and python-service, `guard:dated` only warns: their `guards` entry says `"warnOnly": "no Health or Release"`. The other three are `none` there.
  - **Every stack's exception check** now warns from 14 days before an exception expires. Its failure after expiry is unchanged.
  - **W-11 is true for Health** ("every wait has a hard limit").

- **Release A, part 5a (ADR-0001 rule 9, D7 and D8): an open Critical or High blocks Release, and the gate fails closed.**
  - **New synced `scripts/risk-gate.mjs`** (`scripts/risk_gate.py` on Python) and `scripts/risk-template-rows.json` read `docs/security/risk-register.md`:
    - a Critical or High passes only as *Fixed*, *Fixed (verified)*, or a High *Accepted* for at most 30 days and not expired;
    - a Critical or High row whose status or dates it can't read fails, and so does a row with a severity it can't read or dated after the run;
    - the shipped example rows are ignored only when byte-identical;
    - it reads one unbroken table under one `## Register` heading, splitting cells only on unescaped pipes; a second register or table, a row after a break, a missing `|---|` row, a duplicated column or a row with the wrong number of cells fails;
    - Medium and Low don't stop it.
  - **cloudflare-supabase's Release runs it in the `pick` job** on `origin/main`'s register (no secrets; checkout without persisted credentials). The pick step no longer fetches again: the full checkout already holds `production` and the tags.
  - **D8 (a):** a new owner-only `rollback` input lets a commit released before (a trusted release's commit, `scripts/ops-check.mjs --released-before`) pass an open High, recorded in the run summary and the tag's notes. An open Critical still blocks.
  - **`guard:risk-register` (`tests/risk-register.test.mjs`, `tests/test_risk_register.py`):** the fixtures, and this project's register as warnings on every pull request. On agent-bot and python-service, which have no Release, that warning is the guard (`warnOnly`).
  - **`guard:workflows`** checks that the gate runs in the no-secrets pick job, with exactly the playbook's two commands (reading `origin/main`, with nothing that skips it or carries on after it fails), the `rollback` input passed through as written, and the released-before check run exactly when a rollback is asked for.
  - **W-5 is made true:** baseline rules 23 and 24 now cite `guard:risk-register`. The cloudflare-supabase release steps gain "Rolling back past an open High" and "The risk-register gate".

- **Release A, part 5b (ADR-0001 rule 8, D1): dependencies are exact, locked, from the registry, and old enough.**
  - **New standard text** in `core/security/supply-chain.md`: rule 2 adds one registry, a hashed lockfile and installs with scripts off; new rule 9 requires a version at least 14 days old (30 with an install script), read from the public registry whatever the project's settings say.
  - **New synced `scripts/dependencies.mjs`** (`scripts/dependencies.py` on Python), from `optIns.dependencyGuard`:
    - `guard:dependencies` (`tests/dependencies.test.mjs`, `tests/test_dependencies.py`):
      - exact versions only: no range, tag, URL, git, file, link, alias or workspace;
      - each lockfile entry's `resolved` must be its own tarball on the registry, so a swapped tarball with that tarball's hash fails (bundled entries are covered by their parent's hash);
      - a complete lockfile, with a sha512 integrity hash and a `resolved` URL on `registry.npmjs.org` for every entry, transitive included. On Python, `requirements.txt` with `==` and `--hash=sha256` for every pin, and no index but `pypi.org/simple`, every option on a line read as pip reads it, and comments stripped as pip strips them;
      - a row in the new seeded `docs/architecture/tech-stack.md` for each direct dependency (skipped while the page is absent).
    - `guard:dependency-age`, a new unconditional step of the required check job: on a pull request, reads the publish time of each lockfile entry new against its base (a new version, or the same version with another hash), ignoring `.npmrc` and `pip.conf`. On Python it counts from a release's newest file. It fails closed on a network error, and says it didn't run on a push, whose pull request already checked it. A security patch goes through an exception `dependency-age:<name>@<version>` expiring within 30 days (a longer one fails `guard:dependencies`), the release steps' new "A security patch that's too young".
  - **Workflows install only from a lockfile, with scripts off** (`guard:workflows`; it fails `npm install`, `npm ci` without `--ignore-scripts`, `npx` without `--no-install`, and `pip install` without `--require-hashes`). cloudflare-supabase's smoke and Release workflows now install Playwright from the synced `tools/browser/package-lock.json`, at 1.65.1 (the old default, 1.65.2, was too new to pass the age rule), and the scaffold's `--playwright` option is gone.
  - **`guard:sbom`** records a range as a range once opted in, and lists a tool's lockfile entries with their hashes.
  - **Dependabot** also proposes updates to the project's own packages, after a 14-day `cooldown` (not `tools/browser`, which the playbook upgrades).
  - **`playbook-drift.mjs --apply` regenerates the SBOM** when a synced workflow or tool lockfile changed.
  - **Control files** add `scripts/dependencies.*` and, on cloudflare-supabase, `tools/`.

- **Release A, part 6 (ADR-0001 rule 10): tests tell the truth, and review looks for an agent's mistakes.**
  - **Every test (on Node, every test file) has a time limit and fails by name** (`guard:test-timeout`):
    - New Node scaffolds' `npm run check` and `npm test` run `node --test --test-timeout=60000`. In an existing project's own `check`, the guard warns with the one-line change instead: Node won't take the flag from `NODE_OPTIONS`, so the CI workflow can't add it.
    - Python's synced `scripts/check.sh` now runs the new synced `scripts/run_tests.py`, which gives each test `TEST_TIMEOUT` seconds (60) and names the test that hung.
    - A fixture proves that a hang fails, in each stack.
  - **A quarantine list for flaky tests** (`guard:quarantine`): `quarantine` in `tests/playbook.config.mjs` (Node), `QUARANTINE` in `tests/playbook_config.py` (Python).
    - The list holds at most five tests, each with an owner, a reason and an expiry. It warns from 14 days before an expiry and fails after it.
    - An entry must name a test that exists, and no playbook guard test can be listed.
    - Python's runner skips listed tests by itself. A Node test asks `quarantined(file, name)` from the synced `tests/quarantine.mjs`.
  - **The required job also runs the new guard files by name** (`tests/quarantine.test.mjs`, `tests.test_quarantine`).
  - **The independent-review skill's diff-only prompt** now asks for invented imports or APIs, deleted, skipped or loosened tests, and new mocks where the real path ran.
  - **W-1 and W-2 are made true:** `core/validation.md` cites the two guards.

- **Release A, part 6, fixes from its diff-only review** (part 6 merged before the review finished):
  - **Python's time limit can't be dodged.** The alarm is no longer an `Exception`, so `except Exception` can't swallow it. A watchdog outside Python's signal handling stops the run, with every thread's stack, when the alarm is ignored, a class or module fixture hangs, or a leftover thread holds the exit. `TEST_TIMEOUT` must be 1 to 300.
  - **The runner never skips a guard test.** It checks each quarantine entry with `guard:quarantine` first, and refuses any test in a module the playbook syncs.
  - **`scripts/check.sh` takes `-v`, `-f` and `-k` again**, as it did before the runner.
  - **A quarantine lasts at most 7 days** (five working days).
  - **On Node, no test in a file the playbook syncs can be quarantined**, and an entry must name a test exactly. A guard test's name is matched in any case. On Python, the test's class is checked to hold the method.
  - **Node's limit is per file:** `--test-timeout` limits each test file, which is named when it hangs. The heading above and `core/validation.md` now say so.
  - **A `--test-timeout` that limits nothing now fails:** `0`, a later `0`, or a value that isn't a whole number. A check that calls another script warns that it can't be read. The hang fixture allows 5 seconds, so a slow runner doesn't flake.

- **Release A's release pull request:**
  - `core/process/playbook-versions.md` gives the rollback of a playbook release;
  - the release skill says to tag a release whose tagging failed before anything else is released;
  - the status report flags a `production` commit with no `v*` tag.

**After upgrading** (`playbook-drift.mjs --apply`):
1. **Before your next Release (cloudflare-supabase), the risk register must pass the new gate, which is on from the upgrade (D7):** every Critical or High in `docs/security/risk-register.md` *Fixed*, *Fixed (verified)*, or a High *Accepted* for at most 30 days and not expired, and every row readable: one `## Register` heading with one unbroken table under it. A register from before v2.0 has no Due or Expires column: add both, as in `docs/templates/risk-register.md`. Each pull request's check warns about what would stop it first. On agent-bot and python-service it only warns.
2. Nothing by hand for the guard IDs: `--apply` brings the renamed guard tests and the new secret test (`tests/secrets.test.mjs`, or `tests/test_baseline.py` on Python). On agent-bot it also adds `tests/guard.test.mjs`; your `tests/bot.test.mjs` keeps its old copies of those tests until you remove them.
3. **Regenerate the SBOM once:** `node scripts/sbom.mjs` (`python3 scripts/sbom.py` on Python), and commit it with the upgrade. This version's synced workflows install the browser from a lockfile, so the bill of materials changes, and your current `playbook-drift.mjs` doesn't regenerate it. From this version on, `--apply` does.
4. Your seeded files keep their wording until you edit them: the security ADR's "Enforced by" column, and the risk register's OWASP column. Keep 2021 IDs marked `:2021`, or retag a row as `A0n:2025` when you next touch it.
5. Turn on the new guards when you're ready, in `.playbook.json`'s `optIns` (each stays off until you do, and only goes up once set):
   - `controlFiles: true` once `.github/CODEOWNERS` lists your control files: copy the playbook's `templates/github/CODEOWNERS` for your stack, which lists them;
   - cloudflare-supabase, `schemaFingerprint: true`: apply `db/schema-fingerprint.sql` to both databases, point `health()` at it (return `public.playbook_schema()` under `schema` when the token matches, as the new `001_foundation.sql` does), then set the key. Until then Release compares functions only, as before, and says so;
   - cloudflare-supabase, `migrationGuardsFrom: <your next migration's number>`: migrations from that number on follow the contract, row-level security and ledger rules (`tests/migrations.test.mjs` prints the ledger line a file needs). Earlier ones aren't read, and the number never goes up;
   - `controlFiles`: also add the new control files' CODEOWNERS lines (`db/schema-fingerprint.sql`, `scripts/migration-rules.mjs`, `scripts/release-check.mjs`, `scripts/ops-check.mjs`, the risk gate and `scripts/risk-template-rows.json`);
   - cloudflare-supabase, `productionData: true`: once production holds real data. Do a restore drill and record it in `docs/runbooks/backup-and-restore.md` (take the file from `--apply`'s optional seed files) before you set the key: without a recorded drill, the first one counts from your scaffold date, so an older project is due at once and Health opens an issue until it's done, and on the free plan add the `backup.nightly-dump` exception and set up the Dump workflow (the runbook's steps). For Health to see the dump time, `health()` must return `lastDumpAt` with the token, as the new `001_foundation.sql` does;
   - `dependencyGuard: true` once your dependencies are exact and locked (`npm install`, then commit `package-lock.json`; on Python, `pip-compile --generate-hashes` into `requirements.txt`) and, if you keep `docs/architecture/tech-stack.md`, each direct dependency has a row. From then on, a pull request bringing a version younger than 14 days (30 with an install script) fails the required check;
   - `controlFiles`: also add the CODEOWNERS lines for `scripts/dependencies.*` and, on cloudflare-supabase, `tools/`;
6. Node projects: add `--test-timeout=60000` after each `node --test` in `package.json`'s `check` (the check prints the exact line until you do). To quarantine a flaky test, add `quarantine: []` to `tests/playbook.config.mjs` (or `QUARANTINE = []` to `tests/playbook_config.py`) first. Python projects need nothing: `scripts/check.sh` now runs the timed runner.
7. Health now runs `scripts/ops-check.mjs`: nothing to do. Its new warnings appear in the run log and summary.
8. Recommended, not required to upgrade: until your repository has the code-host controls (the agent's own identity, code-owner review with stale approvals dismissed and the last push approved, and the `v*` tag ruleset: your stack's `new-project` steps), record the gap in `docs/security/risk-register.md` as a High, *Accepted* for 30 days, and renew it monthly until it's done (ADR-0001, D9).

## v2.5.0

Released when the owner runs Release after this version merges.

An ADR is now challenged by blind reviewers before the owner approves it, and every rule it decides is traced to requirements and their acceptance criteria, with a guard that keeps the trace true.

- **New skill `adr-review`:** an ADR is challenged before the owner approves it.
  - Reviewers work blind, each in its own session.
  - A resolver settles every finding (accepted, rejected with evidence, or an owner decision) and revises the draft. The reviewers then check the revision.
  - The loop stops at sign-off or after three rounds. Anything still disputed goes to the owner with both sides.
  - The resolver always runs on the strongest model. Reviewers run on a lighter model unless the ADR is high-impact, which `core/process/decisions-and-reviews.md` defines.
  - The Claude and Codex adapters name the models and say how to start the separate sessions (`adapters/ai/*/skills/adr-review.md`).
  - `feature-development` and `architecture-modernization` now use it for their design review.
- **From an ADR to requirements:**
  - **decompose-requirements** now takes an ADR: every numbered rule of its Decision maps to a requirement's acceptance criteria, or to `No requirement: <reason>`.
  - The ADR template gains **§11 Requirements**. The sections after it move up by one: Reviews is §12, Amendments §15, Implementation notes §16.
  - The requirement template's Trace names the ADR's rules.
  - **close-out** checks that every requirement is Done or Cancelled before an ADR becomes Implemented.
- **New guard, in the docs test (Node and Python):** for every ADR from `adrTraceFrom` (`ADR_TRACE_FROM` in Python) on, and any ADR that has a Requirements table, the check fails when:
  - an Accepted ADR leaves a rule without a row;
  - a requirement it names is missing, doesn't name the ADR back, or lacks a listed criterion;
  - a requirement names the ADR but isn't in its table;
  - an Implemented, Verified or Complete ADR has a requirement that isn't Done or Cancelled.

  The guard tests itself.

**After upgrading** (`playbook-drift.mjs --apply`):
1. Nothing is required: without `adrTraceFrom` in your `tests/playbook.config.mjs` (or `ADR_TRACE_FROM` in `tests/playbook_config.py`), only ADRs that already have a Requirements table are checked.
2. To hold new ADRs to the trace, set it to your next ADR number, for example `adrTraceFrom: 12,`.
3. Add the **adr-review** skill from the release, and re-add **decompose-requirements**, **close-out** and **project-playbook**.

## v2.4.0

Released when the owner runs Release after this version merges.

The playbook proves itself beyond one stack and one AI platform. There are now three project types, each passing its own checks on every profile; a Codex adapter and a cold-start trial for any agent; the continuous-improvement loop with a promotion gate; and a check named for every item of the Definition of Success.
- **Two new stack adapters:**
  - **`python-service`**: an HTTP JSON service on the Python 3.11+ standard library (a WSGI app with validation, stable error codes, a per-caller limit, paging and JSON logs). The playbook's guards are written in `unittest`: the record and exceptions, docs, workflows, engineering, the SBOM (`scripts/sbom.py`). `bash scripts/check.sh` is the one check. CI pins `actions/setup-python` to a commit.
  - **`agent-bot`**: a scheduled bot on Node with no dependencies. It has a fetch guard (https only, the allowlist checked on every redirect hop), budgets of fetches and bytes, a kill switch that stops a run before anything is fetched, items cleaned to known fields, and an empty run that fails. It comes with Check and Run workflows, a kill-switch runbook, and ADR-0001 for its safety baseline.

  Both reuse the shared engine (`scaffold.mjs`, `playbook-drift.mjs`), and `scripts/validate.py` fails if a copy differs between adapters. `--adopt` and every profile work on both.
- **The self-test scaffolds every stack on every profile**, and adopts a repository on every stack:
  - cloudflare-supabase: 69, 75 and 75 tests;
  - python-service: 26 on every profile;
  - agent-bot: 47 on every profile.
- **AI adapter `codex`:** Codex reads `AGENTS.md` natively, so a scaffolded project is ready as it is. The adapter covers putting the playbook beside the project, approvals at T2 and T3, and keeping `AGENTS.md` short. New `docs/agent-trial.md` is the cold-start trial for any platform: one prompt, no help, eight scored checks, and results recorded. It hasn't been run yet; it needs the owner's machine with the agent installed.
- **Continuous improvement:** new standard `core/process/continuous-improvement.md` sets out the eight questions after every initiative, the project and playbook levels, and the promotion gate. A lesson enters the playbook only after holding on two or more projects, with a guard that failed on the old behaviour and the owner's approval. The lessons template gains a **Reusable?** column.
- **Definition of Success:** new `docs/definition-of-success.md` maps each item to the check that proves it, where it runs, and its status. Items 3, 8 and 9 still need evidence from use.
- **The self-test's path check** now also covers `scripts/`, `workflows/` and `skills/` paths in the docs, and resolves adapter-relative paths.
- **Releases are batched (for whoever maintains the playbook):**
  - work pull requests add lines under `## Unreleased` and don't change `VERSION`;
  - one release pull request bumps the version once related work has merged;
  - every pull request targets `main`, and a stacked one is retargeted before it's merged.

  `AGENTS.md`, `CONTRIBUTING.md`, the PR template and `core/process/playbook-versions.md` say how. The self-test fails unless the changelog starts with `## Unreleased` and then the current version's section.

**After upgrading:**
- Run `node scripts/playbook-drift.mjs --playbook <checkout>/adapters/stack/cloudflare-supabase --apply` once. Only `AGENTS.md` and the lessons template change for existing projects.
- To try Codex on a project, put a checkout of the playbook beside it and say where in `AGENTS.md` `## This project`, then run the trial in the playbook's `docs/agent-trial.md`.

## v2.3.0

Released when the owner runs Release after this version merges.

The skills library grows from eight to eighteen. The workflows chain the skills end to end, and an existing repository can be brought onto the playbook without overwriting anything.
- **Ten new skills,** each a tool-free `SKILL.md` and a `skill.json` contract within the context budgets:
  - **assess-codebase**: an evidence-backed map, the gap to the playbook, a recommended profile and a backlog;
  - **decompose-requirements**: requirements with checkable criteria and their proof, cut into one-PR tasks;
  - **plan-implementation**: the design-to-build table, the order of PRs, rollback and risks;
  - **test-generation**: tests that fail before and pass after, for the right reason;
  - **validate-acceptance**: a requirement's status computed from evidence on `main`;
  - **security-assessment**: threat model, baseline table, attack log, findings with deadlines;
  - **ux-review**: tasks walked at three widths, WCAG 2.2 AA, the design system and the words;
  - **performance-review**: measure, the bottleneck, the smallest change, measure again, guard it;
  - **tech-debt-review**: debt found from evidence, priced by its cost of keeping it;
  - **status-report**: shipped, in progress, blocked, risks and numbers, ending with What's left.
- **Eleven workflows** in `workflows/`, validated against `schemas/workflow.schema.json`: new-project initialization, existing-project onboarding, feature development, bug resolution, architecture modernization, security remediation, UX improvement, tech-debt reduction, software release, project health assessment, and lessons-learned integration. Each has entry criteria, steps by skill ID with their dependencies, decision points, approval gates with risk tiers, outputs and completion criteria. `workflows/README.md` explains them and shows one in JSON and in YAML.
- **`validate.py` checks the workflows:** every skill exists, every step depends only on earlier steps, every gate sits before a real step, and every workflow is in the index and in `workflows/README.md`.
- **Onboarding:** the stack adapter's scaffold takes `--adopt` for an existing repository. It never overwrites a file:
  - missing playbook files are written (sync files, and seed files marked `adopt` in `files.json`, such as `tests/playbook.config.mjs`);
  - files that already exist are recorded as the project's own;
  - optional seed files are left for `--apply` to offer.

  The self-test adopts a small repository on every run and checks that nothing is overwritten or left pending. `core/process/playbook-versions.md` describes it in place of the old copy-from-a-scratch-project step.
- **Profiles list the new skills.** Lightweight takes the six it needs; Standard and Advanced take all ten.

**After upgrading:**
- Run `node scripts/playbook-drift.mjs --playbook <checkout>/adapters/stack/cloudflare-supabase --apply` once. No template a project already has changed.
- In Claude, add the ten new `.skill` files from this release, and re-add the eight existing ones (their contracts' versions changed).

## v2.2.0

Released when the owner runs Release after this version merges.

The standards the prompt found missing arrive, each with a guard test or a stated reason it can't have one, and every project gets a software bill of materials checked on every change.
- **New engineering standards** in `core/engineering/`: coding and naming, API design, logging, configuration, technical debt, and performance.
- **New security standards:**
  - `core/security/supply-chain.md`: dependencies as decisions, pinning, a checked SBOM, scanning on every change and on a clock, vulnerability deadlines by severity, provenance;
  - `core/security/security-testing.md`: security acceptance criteria per requirement, and each kind of security test and when it runs.
- **Every engineering and security standard ends with "Enforced by"**, and `scripts/validate.py` fails one that doesn't.
- **SBOM:** new `scripts/sbom.mjs` writes `sbom.cdx.json` (CycloneDX 1.5) from the repository: packages, pinned CI steps, packages CI installs, and CDN files with their integrity hashes. Two runs on the same repository give the same file. New `tests/sbom.test.mjs` fails when the committed SBOM is out of date, so CI checks it on every pull request. The scaffold writes it, and `package.json` gains `npm run sbom`.
- **Engineering guard:** new `tests/engineering.test.mjs` checks:
  - file names (lowercase words joined by hyphens) and migration names;
  - no browser-console calls in shipped client code;
  - the same keys in every environment of `config/environments.json`;
  - every row of `docs/tech-debt.md` has an owner and a review date that hasn't passed;
  - the first page stays within a size budget (150 KB by default).

  Its settings live in `tests/playbook.config.mjs` (`engineering`), with defaults for projects that don't set them.
- **Templates:**
  - the requirement template gains a **Security acceptance criteria** table and a Definition of Ready item for it;
  - new projects get `docs/tech-debt.md`, listed in `docs/README.md`;
  - the Definition of Ready in `core/process/requirements-and-traceability.md` gains the same item.
- **The GitHub Actions adapter** says how the clocked scan and secret scanning are turned on.

**After upgrading:**
- Run `node scripts/playbook-drift.mjs --playbook <checkout>/adapters/stack/cloudflare-supabase --apply` once. The drift script didn't change in this version.
- Run `node scripts/sbom.mjs`, check the components it lists, and commit `sbom.cdx.json`. Until then, `tests/sbom.test.mjs` fails and names the command. Add `"sbom": "node scripts/sbom.mjs"` to `package.json`'s scripts if you like.
- Run the check. If `tests/engineering.test.mjs` fails on names, a page budget or configuration keys, fix it, or set `engineering` in `tests/playbook.config.mjs` with a reason beside each value (the scaffold's copy shows every key).
- To start a debt register, copy the template's `docs/tech-debt.md` from the stack adapter and list it in `docs/README.md`.
- In Settings → Code security, turn on Dependabot alerts, security updates and secret scanning with push protection (the GitHub Actions adapter's README).

## v2.1.0

Released when the owner runs Release after this version merges.

Projects choose how much of the playbook they take on, record each exception to a rule with an expiry, and agents load context within budgets the validator enforces.
- **Adoption profiles:** `profiles/lightweight.json`, `standard.json` and `advanced.json`, each with its skills and its gates (checks and approvals, with risk tiers), validated against `schemas/profile.schema.json` and listed in `index.json`. New standard `core/process/adoption-profiles.md`: choosing by the worst plausible failure, moving up or down a profile, and exceptions.
- **The scaffold takes `--profile`** (default `standard`). On the Cloudflare + Supabase stack:
  - **Lightweight** leaves out the Health workflow, `scripts/health.mjs`, and the test-plan, test-report and model-register templates;
  - **Advanced** adds `.github/CODEOWNERS` and `docs/team/raci.md`.

  `files.json` entries can now name the profiles that get them, and templates can keep a block for some profiles between `{{#PROFILE …}}` and `{{/PROFILE}}` lines. The drift script renders and upgrades each project for its own profile.
- **Exceptions:** `.playbook.json` holds `exceptions`, each with an id, the rule, an owner, a reason and an expiry date. `tests/playbook.test.mjs` fails once one expires and names what to do. The checker tests itself.
- **Context loading:** new standard `core/process/context-loading.md` defines Levels 0–4 and their budgets: 150 lines for the index, 300 for a skill's Level 1, and 200 for its Level 2. `scripts/validate.py` enforces them. `index.json` now has one line per entry (`scripts/format-index.py`). The project-playbook contract lists only the three standards it always needs, and a new `package` field still packages all of `core/` with it.
- **New templates for every profile:** `docs/templates/feature-brief.md`, `handoff.md` and `raci.md`, from the agent-teams standard.
- RACI moves to `docs/team/raci.md` in the requirements standard.

**After upgrading:**
- Run `node scripts/playbook-drift.mjs --playbook <checkout>/adapters/stack/cloudflare-supabase --apply` **twice**. The first run (your v2.0 drift script) takes the new templates and the v2.1 drift script. The second run re-renders with profile blocks: it removes the `{{#PROFILE` marker lines the first run left in `AGENTS.md` and the live-site runbook.
- Your project stays on Standard. To change it, set `"profile"` in `.playbook.json`, then run `--apply`. For Advanced, also copy `docs/templates/raci.md` to `docs/team/raci.md`, add `.github/CODEOWNERS`, and list the RACI in `docs/README.md`.
- If you keep any exception to a playbook rule in prose, move it into `.playbook.json`'s `exceptions` with an owner and an expiry.

## v2.0.0

Released when the owner runs Release after this version merges.

The playbook becomes platform-agnostic in structure. Its rules move into a **universal core** that names no tool, vendor or AI platform. Everything tied to one stack, CI system or AI platform moves into **adapters**. Each skill gets a machine-readable **contract**. No rule is weaker than in v1.4; most moved, and a few were reworded so they hold on any stack.
- **New layout:**
  - `core/`: the standards that were in project-playbook (principles, process, design, security, validation, communication, and the untrusted-data and test-dataset runbooks), with tool names replaced by roles ("the check", "the code host", "the agent"). New `core/process/ci-standard.md` holds the CI rules without the GitHub specifics.
  - `adapters/stack/cloudflare-supabase/`: the scaffold, `files.json`, the templates, the tech-stack page, the staging and secrets runbooks, the path-to-production diagram, `adapter.json` (the defaults a project records), and per-skill steps for new-project, apply-migration and release.
  - `adapters/ci/github-actions/`: the Actions SOP (was `process/sop-ci-and-cost.md`) and what each playbook term means on GitHub.
  - `adapters/ai/claude/` and `adapters/ai/generic/`: how Claude, or any agent without a skills system, loads and follows the playbook.
- **Contracts:** `schemas/` holds JSON Schemas for a skill, a workflow, the index and a project's `.playbook.json`. Every skill has a `skill.json` with its purpose, triggers, inputs, prerequisites, context, procedure, outputs, validation, guardrails (with its highest risk tier), escalation, composition and adapters. `index.json` is the Level 0 index of every skill, standard and adapter. `scripts/validate.py` checks them, with no dependencies.
- **Tool-free skills:** all eight `SKILL.md` files name no vendor or AI platform. Their platform steps are in the adapters, and `scripts/validate.py` fails if a name comes back into `core/` or a `SKILL.md`.
- **Governance:** risk tiers T0–T3 in `core/process/roles-and-go-aheads.md`; each contract names its highest tier.
- **Context loading:** the project-playbook skill describes Levels 0–4 and loads only what a task needs.
- **Packaging:** `scripts/package.sh` copies into each `.skill` the core files and adapter files its contract names, plus `index.json`, so each skill still stands alone.
- **`.playbook.json`** gains `profile` (`standard` for now; Lightweight and Advanced arrive in v2.1) and `adapters` (`stack`, `ci`, `ai`). The drift script fills both in from the adapter's defaults.
- **Templates:** `AGENTS.md` names the project's adapters; `tests/playbook.test.mjs` checks the new fields; the drift script, the smoke and build scripts, the workflow guard and the design-system page point at the new paths.
- **Still stack-flavoured in core:** a few rules keep SQL-database examples (privileged functions, grants), and the validation matrix names the stack adapter's guard-test files. v2.2 generalizes them.

**After upgrading:**
- The `--playbook` folder is now the stack adapter: `<checkout>/adapters/stack/cloudflare-supabase`, not `<checkout>/skills/new-project`. Change it wherever you keep the sweep command.
- Run `node scripts/playbook-drift.mjs --playbook <adapter dir> --apply` **twice**. The first run (your v1 drift script) takes the new files, including the v2 drift script. The second run records `profile` and `adapters` in `.playbook.json`. Until then, `tests/playbook.test.mjs` fails and names that command. If the second run doesn't add them, add `"profile": "standard"` and `"adapters": { "stack": "cloudflare-supabase", "ci": "github-actions", "ai": "claude" }` to `.playbook.json` by hand.
- If you edited `AGENTS.md` outside `## This project`, merge its new first paragraph by hand.
- Re-add all eight `.skill` files in Claude from this release: every one changed.

## v1.4.0

Released when the owner runs Release after this version merges.

The playbook takes in the practices of a long-running analytics project that states figures people act on: one tracker closed on evidence, a fixed way to end every report, and a full discipline for numbers, tests and test data. Nothing about the path to production changes.
- **New standards in project-playbook:**
  - `process/work-tracking.md`: GitHub Issues as the one place for work in progress, six labels, open, progress and close rules (close only on evidence, never on an assumption, read a scheduled run's output before calling it good), owner decisions recorded the same turn in a decision log, the **"What's left"** block that ends every report, and what a session can't do.
  - `process/evidence-and-claims.md`: for products that state numbers: every figure shown with its evidence, tests planned and committed before anything is computed, run once, failures kept, comparisons counted, held-back data, an independent re-derivation, a model register with tiers and a version, challengers scored forward, and change triggers fixed in advance.
  - `runbooks/test-datasets.md`: one job per store, an agent session as scratch, the dataset registry with checksums, the private mirror, verify before every use, and an empty run fails.
- **Principles:** principle 1 now puts work in progress in the tracker and decisions and evidence in the repo. New principle 13: a stated figure carries its evidence.
- **Security baseline** rules 34–37: a new outside supplier is assessed and approved before first contact; secrets never pass through chat and the secret check covers history and published data; accounts with real-world effect are sandbox-only, with the live address refused in code; anything that acts on its own has a kill switch.
- **independent-review** gains a **re-derivation** mode: a separate reviewer reproduces every figure of a test in its own code before a stated number changes.
- **consistency-sweep** checks the tracker against the repo. **close-out** ticks the ADR's issue and ends its report with "What's left". **production-incident** gains three lessons.
- **Smaller changes:** an ADR's **Amendments** table for later decisions that don't reverse it (and a limit, so it doesn't become a work log); stacked pull requests allowed only for an area a project names, with each next PR retargeted to `main` after a merge; "say where it was checked" in reports and validation; four new tests-that-tell-the-truth rules; unavailable controls shown switched off with where they work; a scheduled task's instructions kept as a repo file, and each run stating its date and tools; runbooks end with "Worked if"; projects that state figures say in each changelog line whether a number changed.
- **Templates:** new projects get `docs/decisions.md`, the decision log, from day one. New `docs/templates/decision-log.md`, `test-plan.md`, `test-report.md` and `model-register.md`. The ADR template gains **Tracked in** and an **Amendments** section. The runbook template gains **Worked if**. `AGENTS.md` gains "Tracking work and reporting". The PR template asks for the tracker issue and where checks ran.

**After upgrading:**
- `--apply` updates `AGENTS.md`, the PR template and the ADR and runbook templates, and adds the four new templates. If you edited `AGENTS.md` outside `## This project`, merge the new "Tracking work and reporting" section by hand.
- Create the tracker labels once (`process/work-tracking.md`), or list your own in `## This project`. Move any status list kept in Markdown into issues.
- Start `docs/decisions.md` from its template at the next owner decision, and list it in `docs/README.md` (the docs guard requires it).
- In `## This project`, write what a session can't do here, and say whether the project states figures. If it does, start `docs/model-register.md` and plan the next test with `docs/templates/test-plan.md`.
- Existing ADRs keep their shape. New ADRs use the Amendments section.

## v1.3.0

Released when the owner runs Release after this version merges.

The playbook takes in the practices of a large AI-agent program: accountability and traceability, fail-loud operations, a deeper security baseline, scaling and measurement, and running a team of agents. Nothing about the path to production changes.
- **New standards in project-playbook:**
  - `principles.md`: twelve principles under every rule, each naming what enforces it.
  - `process/requirements-and-traceability.md`: the charter, requirements with checkable acceptance criteria and computed status, the Definition of Ready, decision rights, one escalation format, the RAID log, RACI for teams.
  - `process/fail-loud-and-observability.md`: fail closed, fail loud, fail safe; logs, health and signals; severity levels.
  - `process/scaling-and-measurement.md`: task size, records that don't collide, flow, delivery metrics, cost guardrails, lessons with guards, anti-patterns.
  - `process/agent-teams.md`: roles as agents, the flow, handoff contracts, context and cost.
- **Security baseline** rules 21–33: a named standard (OWASP ASVS Level 2), a threat model in every ADR with security stakes, finding deadlines by severity, expiring risk acceptance, input normalisation, hostile-input tests, where approvals live, dependencies as decisions, and data protection (classification, retention, encryption, no production data outside production, restore drills).
- **Validation:** tests that tell the truth: tiers, confirm a red before acting, quarantine with an expiry, "did not run" is not passed, real paths for controls, per-test time limits.
- **Delivery path:** a Ready stage before work starts, and the Definition of Done asks for the requirement and the proof of each criterion. Branch names carry the requirement or ADR ID when there is one. "Needs you" items carry impact, options, a recommendation and a decide-by date.
- **Templates:** new `docs/templates/charter.md`, `requirement.md` and `lessons.md`. The ADR template gains a **Serves** line and a threat-model table. The risk register gains **Due** and **Expires** columns. `AGENTS.md` gains "Requirements and failing safely". The PR template asks for the requirement.
- **new-project:** day 0 now writes the charter and a first tiny requirement that goes all the way to the first Release.

**After upgrading:**
- `--apply` updates `AGENTS.md`, the PR template and the ADR and risk-register templates, and adds the three new templates. If you edited `AGENTS.md` outside `## This project`, merge the new "Requirements and failing safely" section by hand.
- Your own `docs/security/risk-register.md` is a seed file, so it keeps its columns. Add **Due** and **Expires** at the next security review, and give every Accepted risk an expiry date.
- Nothing else is required. Write `docs/charter.md` from its template when you next plan a release, and list it in `docs/README.md` (the docs guard requires it). Requirements and lessons start when you first need them.

## v1.2.0

Released Dec 6, 2026.

Closing out decisions, and reviewing pull requests blind:
- **Implemented is not Verified.** ADR statuses gain Implemented (merged and tested) and Verified (its check by hand against the real outside system passed). Tests use stand-ins; the smoke and health checks cover the site; the new check by hand covers what neither reaches.
- **New skill: close-out.** After a decision's pull request merges: the definition of done, a checklist for the check by hand, the delivery record, and a report of what is and isn't proven.
- **The delivery record** (`docs/adr/delivery-record.md`): one row per ADR with its PRs, tests, check by hand and status, plus known limits, follow-ups and open questions. **The hand-check list** (`docs/adr/verify-by-hand.md`): one Do/Expect checklist per decision. New projects get both; templates for both are in `docs/templates/`.
- **independent-review** gains a **diff-only mode**: before a PR that changes behaviour, security, data, a migration or a workflow is marked ready, a separate session reviews only its diff and attacks security changes. The PR template has a **Diff-only review** section. Design reviews can run in rounds, with an ID on every finding.
- **The ADR template**: a "How the parts interact" diagram opens the Decision, the owner's decisions are a D-numbered table answered before building, the plan's last phase is the check by hand, and a dated **Implementation notes** section closes each build step with its review and known limits.
- **Pull requests are never stacked**, and a large decision is built in numbered steps, each from the newest `main`.
- **Standards:** an import-boundary guard for projects with layers (`validation.md`), the check contract on other stacks with a Python example (`tech-stack.md`), and scope-gated expensive CI jobs (`process/sop-ci-and-cost.md`).

**After upgrading:**
- `--apply` updates `AGENTS.md`, the PR template and the ADR template, and adds `docs/templates/delivery-record.md` and `docs/templates/verify-checklist.md`. If you edited `AGENTS.md` outside `## This project`, merge the new "Decisions, reviews and close-out" section by hand.
- Nothing else is required. The delivery record and the hand-check list are new seed files, so `--apply` doesn't add them: the **close-out** skill creates them from the templates, and lists them in `docs/README.md`, the first time you close out an ADR. To start one now, copy the two templates into `docs/adr/` and add both to `docs/README.md` (the docs guard requires it).
- Existing ADRs keep their statuses. At the next sweep, an Accepted ADR that is built but unproven can be moved to Implemented.

## v1.1.0

Released Dec 6, 2026.

Check spends less on documentation:
- **Docs-only changes** (Markdown anywhere, `docs/`, `LICENSE`, issue and pull request templates) now run only the docs and playbook guards (`tests/docs.test.mjs`, `tests/playbook.test.mjs`) instead of all of `npm run check`. The new `scripts/check-scope.sh` decides. Every other change, and a Check started by hand, still runs everything. The job always runs, so the required `check` status always reports.
- **New guard** in `tests/workflows.test.mjs`: Check must never use a `paths` filter, because a required status that never reports leaves docs-only pull requests waiting forever.
- The template workflows use `actions/setup-node` v7.2.0.

**After upgrading:**
- Nothing to do by hand if you never edited `.github/workflows/ci.yml`.
- If you did edit it, `--apply` merges three ways. A conflict needs a hand merge: keep your change, and add the scope step plus the two conditional steps.
- Your ruleset needs no change: the job keeps its name, so it still reports `check`.

## v1.0.0

Released Dec 5, 2026.

The first versioned playbook, as a family of skills:
- **project-playbook**: the standards (delivery path, go-aheads, security baseline, design system, validation, docs, CI cost, communication, tech stack) and the non-procedure runbooks (staging, untrusted data pipeline, secrets rotation).
- **new-project**: the scaffold (`new-project.sh`, `scaffold.mjs`, `files.json`, `templates/`).
- **apply-migration**, **release** and **production-incident**: the procedures, each its own skill.
- **consistency-sweep**: now also checks and upgrades playbook drift.
- **independent-review**: unchanged.

New in projects: `.playbook.json`, `.playbook/base/`, `scripts/playbook-drift.mjs`, `tests/playbook.test.mjs`, the version line and the `## This project` section in `AGENTS.md`.

**After upgrading:** nothing (first version). For a repo made before v1.0.0, see `process/playbook-versions.md`, "A repo made before v1.0.0".
