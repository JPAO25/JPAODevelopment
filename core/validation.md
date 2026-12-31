# Validation

**Rule:** if a rule can be checked by a machine, a test checks it on every PR, and you run the same checks locally before pushing. Documents get skipped; tests don't.

## The validation matrix: what's checked, by what, when

| Layer | What | By | When |
|---|---|---|---|
| **Data** | Schema, http(s)-only links, no sudden drop against the published version | `scripts/validate-*.mjs` | The check, CI, the data gate |
| **Logic** | Pure functions (dates, ids, share links, search, calendar text) | unit tests on `core.js` | The check, CI |
| **Parsers of untrusted input** | Any input, however hostile, is parsed or refused: never a crash, never let through | property tests: made-up inputs from a printed seed | The check, CI |
| **Output safety** | `esc`, `safeUrl`, `jsonForHtml`, `cleanText`, `allowedFetch` | `tests/safety.test.mjs` | The check, CI |
| **Built files** | The committed built page (and any generated copies) equal what the sources build | `node scripts/build.mjs --check` | The check, CI. On `main` the bot rebuilds if stale |
| **Engineering** | File and migration names, no console in shipped code, the same config keys in every environment, the debt register's owners and dates, the first page's size budget | the stack adapter's engineering guard | The check, CI |
| **Code scan** | Text run as code, commands through a shell, weak secrets, certificates not checked, queries built from text, data placed in a page as HTML; a file it can't read fails | `guard:static-analysis`, from `optIns.staticAnalysis` | CI only |
| **Supply chain** | The committed SBOM is what the repository gives; every CI step pinned | the stack adapter's SBOM guard, the workflow guard | The check, CI |
| **Security baseline** | Function grants, allowlists, per-caller limits, no `x-forwarded-for`, no secrets | `tests/baseline.test.mjs` | The check, CI |
| **Workflows** | Read-only by default, SHA pins, no PR secrets, `deployment: false`, runners and timeouts, Check never skipped for a draft, Release guards | `tests/workflows.test.mjs` | The check, CI |
| **Design system** | Palette defined once and used by name, shell tokens, identity contract, dark blocks identical, no merge markers | `tests/design.test.mjs` | The check, CI |
| **Docs** | Mermaid syntax, links, paths in current docs, the index lists every page, architecture pages name every workflow, function and job | `tests/docs.test.mjs` | The check, CI |
| **Versions** | Semver from tags, changelog shape, stamping | `tests/changelog.test.mjs` | The check, CI |
| **Database behaviour** | Every migration applied twice to a local Postgres, plus behaviour files | a local runner (db/test/run.sh) | Before a DB PR |
| **Applied database = repo** | `md5(prosrc)` of each function equals the repo's | `scripts/fn-fingerprint.mjs` + SQL | After every migration is applied (the **apply-migration** skill) |
| **Staging = production schema** | Schema fingerprint match | Release, `release-check` | Every Release |
| **Deployed site works** | This exact commit is served, its pages, data, 404, a real flow | `scripts/smoke.mjs` (browser automation) | Staging at Release, production on every push to `production` |
| **Live site up** | Each address answers with the real page (not an error or an Access page), the data parses, the DB `health()` | `scripts/health.mjs` | Hourly (Health workflow), and by hand after any live change |
| **Visual** | Computed styles identical at 1440, 1024 and 390px in light and dark (for a style-only change) | a browser automation script | Before a style refactor merges |
| **Layers** (projects with layers) | No import crosses a boundary the architecture ADR draws (for example, only one folder may import a vendor SDK) | `guard:layers`, from `optIns.layers`, reading the parts declared in `config/architecture.json`; review until then | The check, CI |
| **Stated figures** (projects that state numbers) | Each figure quoted in a doc reproduces from the saved results; every number in force is in the register with its evidence | a quoted-figures script and a register test (`process/evidence-and-claims.md`) | The check, CI |
| **Test datasets** | Every file matches its registered checksum before a test reads it | the project's dataset verifier (`runbooks/test-datasets.md`) | The first step of every test run |
| **Outside systems** | What the tests replace with stand-ins (a model, the code host, a payment provider, a cloud account) works for real | a checklist per decision in `docs/adr/verify-by-hand.md`, run by the owner | After a decision's build merges (the **close-out** skill) |
| **Humans** | The PR security checklist, the code review of a PR, independent reviews of designs, the owner's look at staging | the template, a separate review session, reviewers, the owner | Every PR (code review: those that change behaviour, security, data or a workflow), big designs, every Release |

## The check

**The check** is one local command that runs every check, and CI runs that same command. A check that needs the network or a tool of its own (a new package's age, the code scan) runs only in CI, before it, and the local check says the scan didn't run. The command is the only contract the playbook places on a stack: keep it, and swap the tools underneath. Each stack adapter names its command and what it chains (for example lint, the layer guard, the tests, and a check that built files match their sources).

| Part | What it does | Rule |
|---|---|---|
| The one check | Runs every part below, in one command | CI runs this same command, after the guards and the steps that run only there |
| Lint | Style and obvious faults | Only where the stack needs it |
| `guard:layers` | Every code file is in one declared part, which imports and names only what it may, and the overview page names every part | It keeps honest code tidy; it isn't a security boundary |
| Tests | Guard tests and behaviour tests | Each has a time limit (or each file does, where the runner limits files) and fails by name |
| Dependencies | A committed lock file, or none | Every dependency is a decision (security baseline rule 28) |
| Built files | The committed build equals what the sources build | A check mode of the build |

Everything else carries over unchanged on any stack: the go-aheads, draft PRs, guard tests mutated once, ADRs, reviews and the close-out.

## Tests that tell the truth

A check is only worth its result if the result is honest. These rules keep it that way.

| Rule | Minimum |
|---|---|
| **Three tiers.** While working, run the fast tier (the smoke tests, seconds) and the tests for what changed. Before every push, run the full check. CI runs the full check once per ready PR | A smoke marker or file; the check is the full tier |
| **One command runs the checks exactly as CI does.** Same flags, same environment variables | The check: one command, the same locally and in CI |
| **Write the test first and see it fail for the right reason.** A guard test is mutated once (below) | Part of the Definition of Done |
| **A parser of untrusted input also gets property tests.** The test makes up inputs, hostile ones included, and claims what holds for all of them: it never crashes, and nothing forbidden gets through | A fixed number of cases, a time limit, and the seed printed on failure, so the same case runs again. No new dependency is needed: a small seeded generator does it |
| **Test the tests of pure logic by hand.** Break the rule once and see the test fail (below). No project needs a mutation tool. One added later has a time limit and reports "did not run" when it runs out, never "passed" | The mutation recorded with the test |
| **Confirm a red before you act on it**: run it three times. If it fails every time, it's not flaky | Never re-run CI to see if it goes away; read the log (`process/ci-standard.md`) |
| **Quarantine a truly flaky test with an owner and an expiry** (default: at most 5 tests, 5 working days), then fix or delete it. A guard test is never quarantined | A dated quarantine list in the test config; `guard:quarantine` fails a sixth entry, an expired one or a guard test |
| **A red `main` comes first.** One owner fixes it; other merges wait; only failures new to a PR are that PR's problem | The health of `main` is checked before any PR is marked ready |
| **"Did not run" is not passed.** A skipped or unreported check counts as not passed | Required checks always report (no `paths` filter, `process/ci-standard.md`) |
| **A fake passes what the real thing fails.** Every safety control has at least one test through the real path, and stand-ins never stand in for proof of a control | The check by hand (the **close-out** skill) covers outside systems |
| **Tests can't reach paid or live systems by accident.** A test that could start a paid service or write production is refused by the test setup, not by luck | A guard in the test helpers |
| **Each test has a time limit and fails by name**, so one hang can't stall the suite. Where the test runner limits a whole file at a time, the file is named, and the tests before the hang still report | `guard:test-timeout`: the check runs every test, or every test file, under a time limit, and the limit can't be caught, ignored or set to zero (a project's own older check command warns until it adds one) |
| **Pin the environment**: runner image, tool versions, actions by SHA, a committed lock file where there are dependencies | `guard:workflows`: the workflows pin the runtime and the actions, and they are control files |
| **Test on a clean machine.** CI starts from a fresh checkout; local state hides missing setup | The Check workflow |
| **Measure the suite before speeding it up.** A few slow tests usually cost most of the time | A durations report; on a past project 3% of tests took 53% of the time |
| **Look at the screen with real data** before calling UI work done | The owner's look at staging; the visual check above |
| **A check that passes instantly may have checked nothing.** Every verifier reports how much it checked, and an empty or unknown run fails | On a past project a dataset verifier "passed" in 0.03 seconds on an empty run |
| **Reproduce before fixing.** Rebuild the failing case, see the old code fail on it, then fix and see it pass | On a past project a fix made on reasoning alone was still wrong |
| **Don't guess at an environment you can't run.** If the failure is in a browser, device or machine you don't have, ask the owner for a short check there instead of shipping a guess | On a past project two guessed browser fixes were pushed; the cause was the browser's own cache, found with a two-step check by the owner |
| **Say where each check ran**: this session, CI, staging, production or the owner's machine | `communication.md` |

## Adopting the guard tests

1. A project made with the **new-project** skill has them already. For an existing repo, the scaffold's adopt mode writes the missing ones; to copy them by hand, take each file your stack adapter's file list names, from wherever it points (some are shared by every stack).
2. Edit `tests/playbook.config.mjs`: doc paths, palette, identities, allowlists.
3. Run the tests. Fix what fails, or set a check to `null` or `[]` where it doesn't apply yet.
4. **Mutate once** per guard you rely on: break the rule on purpose (hard-code a brand hex, add an unpinned action, grant a function to `anon`), see the test fail with a clear message, then restore it.

## Writing a new guard test

- **Give it a guard ID and name it after the rule**, in words: `"guard:db-grants: every SECURITY DEFINER function says who may call it"`. An ID is "guard:" then lowercase words joined by hyphens. A test's name starts with its ID, in the stack's naming form (a test named `test_guard_db_grants…` in a language where `:` and `-` can't appear in a name).
- **Register it.** A guard that runs in projects goes in each stack adapter's guard registry: its ID, mapped to the playbook-owned file that holds its test, or to "none" with a reason from the fixed list (no database, no site, no public endpoint, no outbound fetch, no fetch pipeline, nothing autonomous). A guard that skips when its input is absent (no site, no debt register yet) enforces only where that input exists. A guard that runs only on the playbook itself goes in the index's guard list and prints its ID when it runs. Some guards can never be "none": every stack ships them.
- **"Enforced by" starts with guard IDs or `review`**, in each of its three forms: a `## Enforced by` section's first line, a table column headed "Enforced by", and an inline paragraph that starts with it in bold. Text after the IDs may say more (`` `guard:secrets`; review: the full history before a push ``). A rule only some stacks carry out says so through the registries, never by naming a stack. The validator fails an unregistered or malformed ID, an ID no stack ships, a statement that starts any other way, and a registered file with no live, unskipped test named for its ID.
- **The message tells the fix**: `use var(--brand) for #C2283F`, `describe these workflows in docs/architecture/ci-cd.md`.
- **Test the checker itself** with a small bad input and a small good input, so a broken regex can't pass silently.
- **"Docs name everything that exists" beats "docs exist"**: list the parts from the source of truth (folders, migrations), then check the doc.
- **No wall-clock budgets** that depend on the runner's speed. Count work instead.
- **A false positive is fixed in the test's pattern or allowlist, with a reason**, never by skipping the test.
