# Developer review: ADR-0004, checkable architecture (`docs/adr/0004-checkable-architecture.md`, draft v2, commit `9ff176b`), round 2

## Verdict: go

All five blocking findings are closed, and so are the other eleven. The cuts did most of it: no version file, no new workflow, no incident line in tags. Nothing new is blocking. Four new findings should be fixed in the ADR's wording or in the requirement files, and two are nice to have. Each fix is a cut or a sentence.

**How I checked:** I read draft v2 against v1 and the code it touches. I prototyped the raw-text reader and ran it on the shipped files and 11 hostile cases. I ran Semgrep 1.190.0 on nine files, seven of them invalid JavaScript and one invalid Python. I scaffolded an agent-bot, and ran the opt-in ratchet and a release sequence in scratch folders. **Not checked:** the hosted runner's image, the host's API for rulesets, and Semgrep's install on the runner.

## Round-1 findings

| Finding | Status | Evidence |
|---|---|---|
| DEV-01 | Closed | Rule 9 and §4 say the guards and the SBOM don't read this lockfile today and are extended, on all three stacks. The fixtures are criteria. `tools_here()` in `dependencies.py` still looks only for `package.json`, so the work is real and named |
| DEV-02 | Closed | Rule 12: the version file is cut. See DEV-R2-02 for the same trap in a new place |
| DEV-03 | Closed | Rule 6 reads raw text. In my prototype all four cases of the condition were caught (use after the pattern, import after `/["]/`, inside `${}`, unterminated string), and `core.js` gave no false alarm. DEV-R2-01 is a new, smaller gap |
| DEV-04 | Closed | Rule 1, third bullet, `guard:openapi` included. The workflow test is a criterion |
| DEV-05 | Closed | Rule 11: no new workflow, so the CI-page test has nothing new to name and no schedule starts |
| DEV-06 | Closed | Rule 6: code files git tracks, reasons for exclusions, zero files fails |
| DEV-07 | Closed | Rule 9: unread means failed. **Ran it:** five of seven invalid JavaScript files gave a `PartialParsing` entry in the JSON's `errors`, only at level `warn`. So the guard must fail on any entry, not on Semgrep's exit code. The invalid Python file and a duplicate `const` gave no entry, but the code after the error was still read and reported |
| DEV-08 | Closed | Rule 9: this repository's check runs the samples. The Python and its virtual environment are criteria |
| DEV-09 | Closed | Rule 1: a new path only warns until its guard's key is on |
| DEV-10 | Closed | Rule 5: seeded platform and runtime rows; an empty table fails |
| DEV-11 | Closed | Rule 7: "wherever the document describes one"; no body needs none; agent-bot carries no guard |
| DEV-12 | Closed | Rules 12 and 13: the tag's notes are no longer used; only full runs count |
| DEV-13 | Closed | Rules 6 and 9 and §9 state the limits |
| DEV-14 | Closed | `guard:parts`, the costs and two stacks' measures are cut |
| DEV-15 | Closed | Rule 4: Deprecated keeps the same trace |
| DEV-16 | Closed | Gone with the version file |

## A. Blocking issues

None.

## B. Should fix

- **DEV-R2-01 (criterion): the reader still reports too little in three cases, though rule 6 says "never too little".** Two come from the resolution's own criteria, "a property doesn't match" and "lines wholly a `//` comment are skipped". **Ran it**, with a prototype that follows them:
  - `[...document.querySelectorAll('a')]` found nothing: the spread's last dot looks like a property's dot;
  - `// ${document.title}` inside a template literal, and `// */ document.title` closing a block comment, were skipped as comments, and an import on such a line was too;
  - `import x from /* a */ "./secret.mjs"` gave no import and no failure.

  **Fix:** three dots aren't a property; a `//` line that holds `*/` or `${` isn't skipped; an `import`, `export … from` or `require` the reader can't resolve fails. **Test:** each line above is caught, and `row.document` still passes.
- **DEV-R2-02 (criterion): one new workflow assertion would break an upgrade, as DEV-02 did.** The resolution (SEC-01) has `guard:workflows` fail a pip install without both `--require-hashes` and `--only-binary :all:`. That guard has no key and reads every workflow, the project's own too (`workflows.test.mjs:288`). Its own list of good lines holds `pip install --require-hashes -r requirements.txt` (`:281`). **Ran it:** a scaffold with that line in its own workflow passes today; the new assertion would turn it red. **Fix:** ask for `--only-binary` only on the install from `tools/sast/`. **Test:** `guard:upgrade`'s project-owned workflow gains that line, and passes with no edit.
- **DEV-R2-03: `byHand`'s "as expected: yes or no" has no meaning for "no", and publishes what it's meant to hide (rule 11).** Nothing says what the guard does with a "no", so a known weakness can pass until its date. In a public repository, "bypass list: as expected: no" in a committed file tells everyone what's unprotected, which §4's "Weaknesses, in a public repository" row says the file doesn't do. **Fix, a cut:** drop the field. An entry means "checked, and as expected"; a setting that isn't as expected gets no new date until it's fixed. **Test:** the guard refuses an entry with any field beyond the name, the role and the date.
- **DEV-R2-04: rule 13's definition of a rollback also counts going forward again, and the bot's commits skew lead time.**
  - "One with no new commit is a rollback." **Ran it:** releasing A, B, A, then B again gives 1, 1, 0 and 0 new commits, so the return to B counts as a second rollback and doubles the rework. Say instead: a rollback releases a commit older than the one live before it. A repeat of a released commit is neither a rollback nor a new release.
  - After each release, Release pushes its own "Changelog: vX" commit to `main` (`release.yml`, the last step), so it waits the whole interval for the next one. With weekly releases and one fix merged an hour before each, the median within a release is 84.5 hours, not 1. Leave out the bot's commits.

  **Test (criterion):** both sequences are in the hand-computed fixture.

## C. Nice to have

- **DEV-R2-05: rule 1 differs from ADR-0001 rule 3, and the header doesn't say so.** That rule and `core/process/playbook-versions.md` say a new scaffold sets **every** key; rule 1 leaves `platformDrift` out. Add it to "Amends", and change the words in the standard. Say too what the next major release does with this key in a project that has no `config/platform.json`: ADR-0001 rule 3 turns every key on then.
- **DEV-R2-06: the check's duration is measured on one stack only.** The script ships on cloudflare-supabase, but Check runs on all three. D3's reason, "nothing there records a deploy", doesn't cover durations. No code needed: say in rule 12 that the other two don't get it.
- Note for the build: Health's job is limited to 10 minutes and its steps already add up to 9 (`health.yml`: 4, 3 and 2), so the comparison needs a short limit or a longer job.

## D. What's good and should stay

- The platform comparison as a step of the required job: it can't stop unseen, and it needs no schedule, issue or write permission.
- Reading JavaScript raw and accepting false alarms. It's simpler than a tokenizer, and the four shipped scripts showed only real words: `fetch` in the bot's two files, and `self` in `build.mjs`'s policy strings. None of those layers needs to forbid them.
- The guard's own file list against Semgrep's `scanned` list: the JSON's `skipped` was empty in my run, so that comparison is what catches a skipped file.
- §6's rollback steps work. **Ran it** with today's ratchet: keeping the new keys fails (3 problems), removing them without exceptions fails (3), and removing them with exceptions passes.
- Measures only where releases are recorded, built on `trustedReleases` and `releasedCommit`, which `ops-check.mjs` already uses.

## E. Claims in the design that are wrong against the code

| Claim (§) | What the code does | Evidence |
|---|---|---|
| The guard reports "never too little", so "a misread can't hide anything" (§2 rule 6) | Not yet, under the resolution's criteria | DEV-R2-01 |
| The file never says what's unprotected (§4) | An "as expected: no" does | DEV-R2-03 |
