# Validation

**Rule:** if a rule can be checked by a machine, a test checks it on every PR, and you run the same checks locally before pushing. Documents get skipped; tests don't.

## The validation matrix: what's checked, by what, when

| Layer | What | By | When |
|---|---|---|---|
| **Data** | Schema, http(s)-only links, no sudden drop against the published version | `scripts/validate-*.mjs` | `npm run check`, CI, the data gate |
| **Logic** | Pure functions (dates, ids, share links, search, calendar text) | unit tests on `core.js` | `npm run check`, CI |
| **Output safety** | `esc`, `safeUrl`, `jsonForHtml`, `cleanText`, `allowedFetch` | `tests/safety.test.mjs` | `npm run check`, CI |
| **Built files** | The committed built page (and any generated copies) equal what the sources build | `node scripts/build.mjs --check` | `npm run check`, CI. On `main` the bot rebuilds if stale |
| **Security baseline** | Function grants, allowlists, per-caller limits, no `x-forwarded-for`, no secrets | `tests/baseline.test.mjs` | `npm run check`, CI |
| **Workflows** | Read-only by default, SHA pins, no PR secrets, `deployment: false`, runners and timeouts, Check skips drafts, Release guards | `tests/workflows.test.mjs` | `npm run check`, CI |
| **Design system** | Palette defined once and used by name, shell tokens, identity contract, dark blocks identical, no merge markers | `tests/design.test.mjs` | `npm run check`, CI |
| **Docs** | Mermaid syntax, links, paths in current docs, the index lists every page, architecture pages name every workflow, function and job | `tests/docs.test.mjs` | `npm run check`, CI |
| **Versions** | Semver from tags, changelog shape, stamping | `tests/changelog.test.mjs` | `npm run check`, CI |
| **Database behaviour** | Every migration applied twice to a local Postgres, plus behaviour files | a local runner (db/test/run.sh) | Before a DB PR |
| **Applied database = repo** | `md5(prosrc)` of each function equals the repo's | `scripts/fn-fingerprint.mjs` + SQL | After every migration is applied (the **apply-migration** skill) |
| **Staging = production schema** | Schema fingerprint match | Release, `release-check` | Every Release |
| **Deployed site works** | This exact commit is served, its pages, data, 404, a real flow | `scripts/smoke.mjs` (Playwright) | Staging at Release, production on every push to `production` |
| **Live site up** | Each address answers with the real page (not an error or an Access page), the data parses, the DB `health()` | `scripts/health.mjs` | Hourly (Health workflow), and by hand after any live change |
| **Visual** | Computed styles identical at 1440, 1024 and 390px in light and dark (for a style-only change) | a Playwright script | Before a style refactor merges |
| **Layers** (projects with layers) | No import crosses a boundary the architecture ADR draws (for example, only one folder may import a vendor SDK) | an import-boundary test or linter, named in that ADR | `npm run check`, CI |
| **Outside systems** | What the tests replace with stand-ins (a model, GitHub, a payment provider, a cloud account) works for real | a checklist per decision in `docs/adr/verify-by-hand.md`, run by the owner | After a decision's build merges (the **close-out** skill) |
| **Humans** | The PR security checklist, the diff-only review of a PR, independent reviews of designs, the owner's look at staging | the template, a separate review session, reviewers, the owner | Every PR (diff-only: those that change behaviour, security, data or a workflow), big designs, every Release |

## `npm run check`

```json
"scripts": {
  "build": "node scripts/build.mjs",
  "test": "node --test",
  "validate": "node scripts/validate-data.mjs",
  "check": "node scripts/validate-data.mjs && node --test && node scripts/build.mjs --check",
  "site": "node scripts/build.mjs --site"
}
```

## Adopting the guard tests

1. A project made with the **new-project** skill has them already. For an existing repo, copy `templates/tests/*.mjs` and `templates/scripts/*.mjs` from the new-project skill.
2. Edit `tests/playbook.config.mjs`: doc paths, palette, identities, allowlists.
3. Run `node --test`. Fix what fails, or set a check to `null` or `[]` where it doesn't apply yet.
4. **Mutate once** per guard you rely on: break the rule on purpose (hard-code a brand hex, add an unpinned action, grant a function to `anon`), see the test fail with a clear message, then restore it.

## Writing a new guard test

- **Name it after the rule**, in words: `"rule 1: every SECURITY DEFINER function says who may call it"`.
- **The message tells the fix**: `use var(--brand) for #C2283F`, `describe these workflows in docs/architecture/ci-cd.md`.
- **Test the checker itself** with a small bad input and a small good input, so a broken regex can't pass silently.
- **"Docs name everything that exists" beats "docs exist"**: list the parts from the source of truth (folders, migrations), then check the doc.
- **No wall-clock budgets** that depend on the runner's speed. Count work instead.
- **A false positive is fixed in the test's pattern or allowlist, with a reason**, never by skipping the test.
