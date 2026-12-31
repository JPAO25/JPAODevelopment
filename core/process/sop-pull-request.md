# SOP: a pull request, start to merge

**Purpose:** get one piece of work from idea to `main` with as little CI spend and review effort as possible, and nothing left undone.
**Applies to:** every change. **Owner of the step:** the author (agent or person).

## Procedure

1. **Start from the newest `main`.**
   ```sh
   git fetch -q origin main && git switch -c kind/topic origin/main
   git log --oneline -10    # know what changed recently
   ```
2. **Read the rules**: `AGENTS.md`, the relevant `docs/` page, and any status note on the topic.
3. **One PR per piece of work, from `main`, never stacked.** Group related changes, but a refactor goes first, in a pull request of its own. Don't open a second PR for the same fix: check open PRs first. Never branch from another open PR: each PR must merge and fail on its own. A large decision is built in numbered steps (step 1, step 2), each its own PR from the newest `main`. **The one exception** is a project whose `AGENTS.md` `## This project` names an area where the owner allows stacked PRs. There, each PR is based on the one before, its checks pass on its own, the owner merges in order, and **after each merge the next PR is retargeted to `main`** at once, so nothing waits on a base branch that's gone.
4. **Make the change, with tests and docs in the same PR:**
   - pure logic → `core.js` plus a unit test;
   - a new part (workflow, table, job, function, service) → its diagram in `docs/architecture/`;
   - something people would notice → one line under **Unreleased** in `CHANGELOG.md`, with the PR number;
   - something security-relevant → a row in `docs/security/risk-register.md`;
   - a new doc → listed in `docs/README.md`.
5. **Rebuild** if you changed sources: `node scripts/build.mjs`.
6. **Run the check locally until it passes.** Don't push to find out.
7. **Commit** with a plain sentence-case message (see `communication.md`). Agents commit under the author identity their AI adapter names, with the session's attribution lines.
8. **Push once.** Open the PR **as a draft** (REST: `gh api repos/<owner>/<repo>/pulls -f title=… -f head=… -f base=main -f body=… -F draft=true`).
9. **Fill in the template**: What and why (link the issue, ADR or R-nn), the security checklist, Docs and design, Code review, Testing (the commands and the pass count).
10. **Code review**, if the PR changes behaviour, security, data, a migration or a workflow: a separate session reads the diff first, then the code around it, without your reasons, as deep as the risk calls for (the **code-review** skill). Fix every finding with a test, or leave it with a reason; push the fixes together; record the findings in the PR body.
11. **Mark it ready** when it's done and checked. CI Check runs once.
12. **If Check fails, read the log and fix the cause.** Don't re-run it to see if the failure goes away.
13. **If the PR is `dirty` (conflicts):** rebase only your commits onto the newest `main`, re-run the checks, and force-push with a lease.
    ```sh
    git fetch origin main
    git rebase --onto origin/main <your-first-commit>^
    git push --force-with-lease
    ```
    Changelog conflicts: keep both lines.
14. **After the merge**, do any manual staging steps at once (migrations: the **apply-migration** skill) and record them in the PR. If the PR built a step of an ADR, close it out (the **close-out** skill): the ADR's implementation note, the delivery record, and the check by hand if one is needed.
15. **Report** to the owner: the link, green or not, what changed, what needs him.

## The PR body

```
## What and why
<what changes, why; link issue / ADR-nnnn / R-nn>

## Security checklist (baseline)
- [ ] No new public access (or allowlisted with a reason and a per-caller limit)
- [ ] New DB functions locked down in the same migration
- [ ] No secrets
- [ ] Outbound fetches allowlisted, each redirect checked before it is followed
- [ ] Data in the page escaped; links http(s) only
- [ ] CSP / SRI changes deliberate
- [ ] Workflows: no new write permissions beyond the job; actions pinned
- [ ] Migrations safe to re-run; applied to staging after merge and recorded here
- [ ] Risk register updated if a risk changed

## Docs and design
- [ ] Built files rebuilt   - [ ] Diagrams   - [ ] Design system   - [ ] Visitor-facing privacy text approved   - [ ] Live site checked after any live change

## Code review
- Reviewed commit: <sha>
- Reviewer 1: <name, and what they looked for>
- Reviewer 2: <for a high-risk change>

Depth and why. N findings (blocking / should fix / minor), each fixed with a test; left as they are, with why; each criterion's verdict. Or: not needed (docs only).

## Testing
The check: N tests, 0 failures. <anything checked by hand>
```

The full template is the project's pull request template (from the new-project skill).

## Anti-patterns

- Pushing commit by commit (each push can cost a CI run)
- "Applies on merge" written in a PR, as if a migration applies itself (the **apply-migration** skill, "Why this exists")
- A docs-only PR that quietly changes behaviour. Keep bug fixes in their own PR
- Editing a built file by hand
- Branching from another open PR (stacking): it can't merge or fail on its own
