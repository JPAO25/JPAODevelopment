# SOP: versions and the changelog

**Every Release is a version** in the form `major.minor.patch` ([semver](https://semver.org)), tagged automatically by the Release workflow. Data refreshes are not versions.

## Which bump

| Bump | When |
|---|---|
| **patch** | Fixes, polish, internal changes people might notice |
| **minor** | Something new that visitors or the owner will notice |
| **major** | A change people must adapt to: new addresses, saved data that no longer carries over |

The owner picks the bump in the Release form. The next number comes from the **highest existing tag** and the versions already in `CHANGELOG.md`, so no number is ever used twice.

## The changelog line

- A PR that changes something a visitor or the owner would notice adds **one line under `## Unreleased`**: plain words, written for the reader, ending with the PR number: `- Search by date: type "Mar 12" or "next friday" in the search box (#220)`.
- **A project that states figures** (`process/evidence-and-claims.md`) ends every line with whether a stated number changed: "No number changed.", or which number, from what to what.
- Docs-only and test-only PRs don't add a line.
- On a conflict, keep both lines.

## What Release does with it (`scripts/changelog.mjs`)

1. After `production` is pushed, it tags `vX.Y.Z` on production's release commit, as the bot.
2. It publishes a GitHub Release page whose notes are the Unreleased bullet lines.
3. It moves **only the lines the released commit had** into a new `## vX.Y.Z` section ("Released <date> (main `<sha>`)"). Lines added later stay under Unreleased.
4. A Release with nothing listed still gets a section: "No listed changes (a re-release or a rollback)."
5. If tagging fails, production is still out. The run summary says so, and you tag by hand: `git tag -a vX.Y.Z <commit> -m "<Project> vX.Y.Z"`, push the tag, and create the Release page from the changelog notes.

## The file's shape

```markdown
# Changelog

<one paragraph: what a version is, how bumps are chosen, how to add a line>

## Unreleased

## v1.0.2

Released Dec 5, 2026 (main `1758381`).

- <line> (#234)
```

`tests/changelog.test.mjs` keeps this shape: semver from the highest tag, notes taken from the Unreleased bullets, only shipped lines moved, a Release with nothing listed still gets a section, and Unreleased sits above the newest version.
