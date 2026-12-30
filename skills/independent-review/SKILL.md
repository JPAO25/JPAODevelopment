---
name: "independent-review"
description: "Review a design or ADR as an independent SRE, developer, database, security or UI/UX reviewer, a pull request from its diff alone, or a test result by re-deriving every figure in your own code, with a verdict and evidence. Use before building anything big or hard to undo, before marking ready a PR that changes behaviour, security, data or a workflow, and before a stated number changes."
---

# Independent review

Before a sizable or hard-to-undo change is built (a new public endpoint, a randomizer on the landing page, an admin area, a scraping pipeline, a new environment), get one or more reviews from a reviewer who **didn't write the design and hasn't watched it being built**, so the work isn't grading itself. Each review is a file in `docs/research/<date>-<topic>-review/<role>.md`, and the ADR gets a Reviews section mapping every condition to its resolution.

It has three modes: a **design review** before building (below), a **diff-only review** of a pull request before it's marked ready, and a **re-derivation** of a test result before a stated number changes (both at the end).

## Pick the roles

| Role | Looks for |
|---|---|
| **SRE** | Unbounded loops and time (cap iterations **and** milliseconds), when code runs relative to rendering, layout shift on the landing page, kill switches that a redeploy or nightly publish silently undoes, blast radius, monitoring, rollback |
| **Developer** | Correctness against the real code (cite file:line), state handling, edge cases, the test strategy, and claims in the design that are wrong against the code |
| **Database** | Function signatures (a new argument makes an overload that gets default public grants), grants restated, per-caller limits and caps, idempotent migrations, the blast radius of replacing a hot function, "nothing applies itself" |
| **Security** | The project's security baseline rule by rule, injection (HTML, JSON in `<script>`, line-based formats like iCalendar), outbound fetches allowlisted, with each redirect checked before it is followed, secrets, workflow tokens and triggers. Findings go to the risk register |
| **UI/UX** | Consistency with the design system, phone layouts at 390px, contrast measured in both modes (not eyeballed), focus and keyboard, reduced motion, missing states (empty, loading, error, too few, ended) |

For a security-sensitive or customer-facing change, use at least SRE, developer and security.

## How to review

1. **Read the design whole, then the code it touches.** Verify every claim it makes about existing behaviour against the code, and measure where performance matters (for example, time a hot function per call and scale to a low-end phone).
2. **Write findings with evidence**: file:line, a measurement, a reproduction. No finding without a source you read in this session.
3. **Every blocking issue gets a concrete Condition**: the fix, and the test that proves it.
4. **Say what's right and should stay**, so it doesn't get "fixed" away.

## The report

```markdown
# <Role> review: <what> (branch `...`, commit `...`)

## Verdict: go | go, with conditions | no-go
One paragraph: what's right, how many gaps block it as written, and the kind of fix each needs.

## A. Blocking issues
1. **<Title> (design §x.y).** What's wrong, with evidence (`src/file.js:123`, a measurement).
   **Condition:** the concrete fix, and the test that proves it.

## B. Should fix
## C. Nice to have
## D. What's good and should stay
## E. Claims in the design that are wrong against the code
| Claim (§) | What the code does | Evidence |
```

## Rounds and IDs (for big or contested designs)

When a design goes through more than one round, or more than two reviewers:
- Give every finding an **ID**: the role and a number, with the round from round 2 on (`SRE-01`, `UX-04`, `SRE-R2-03`). Conditions keep their ID through every round.
- Keep each round's reviews and each draft of the design in the review folder (`round1-sre.md`, `draft-v1.md`), with a short `README.md` listing the rounds, their inputs and their outcome.
- Stop when every reviewer signs off ("go" or "go, with conditions" with every condition resolved).

## After the reviews

- Add a **Reviews** table to the ADR: Reviewer | Verdict | Condition | Resolution (with the PR that resolved it).
- Put anything only the owner can decide under the ADR's "Decisions for the owner", with options and a recommendation.
- The build PR links the reviews and shows each condition met. Once something is built, a follow-up review of rules added after the original review is cheap and often finds one more gap.

## Diff-only review of a pull request

Before a pull request is marked ready, if it changes behaviour, security, data, a migration or a workflow, a reviewer that sees **only the diff** checks it. The builder knows what the code was meant to do; this reviewer judges only what it does. Docs-only and wording-only pull requests don't need one: say so in the PR body.

1. **Make the diff:** `git fetch -q --depth=50 origin main && git diff origin/main...HEAD > /tmp/review.diff`.
2. **Hand it to a separate agent session with nothing else**: no ADR, no chat, no tour of the repo. If you wrote the change and no separate session is available, say that the review isn't independent, and do it anyway reading only the diff. The prompt:

   > You are reviewing a change you did not write. You have only this diff. Find what is wrong: bugs, unhandled errors, races, missing tests, tests that pass for the wrong reason, docs that now disagree with the code, secrets or personal data in logs, errors or text a user sees, and anything a user would trip on. Look hard for an agent's mistakes: an import, function, option or API that doesn't exist in the version the project uses; a test deleted, skipped, quarantined or loosened (a weaker assertion, a wider tolerance, a lower time limit, a guard's list made shorter); and a new mock or stand-in where the real path used to run. For each finding give a severity (blocking, should fix, minor), file:line, what goes wrong, an input or sequence that shows it, and the fix. Report nothing you can't show from the diff.

3. **Security changes are attacked, not only read** (anything on the security baseline: access, secrets, tokens, outbound fetches, user input reaching HTML, SQL or a shell, workflows). Add to the prompt: *"Then try to break it: forge or replay input, reach a host or a file you shouldn't, leak a secret into a log or an error, race a limit, escape a sandbox. Report each attempt and whether it worked."*
4. **Every finding is fixed with a test** that fails before the fix and passes after, or left as it is with a one-line reason. Run the full check again.
5. **Record it** in the PR body's **Diff-only review** section (the count by severity, each fix with its test, what was left and why), and, for a decision's build step, in the ADR's dated implementation note. A clean review is reported as clean, with what was checked.


## Re-derivation of a result

Before the owner is asked to change a number people act on, or before a figure is shown as tested for the first time, a reviewer who didn't run the test **reproduces every figure in its own code**. The builder's script can be wrong in a way its own tests share; a second implementation from the written plan catches that.

1. **Hand over only** the test's plan (committed before the run), the report, the registered datasets and their checksums. **Not** the analysis script. If no separate session is available, say the check isn't independent.
2. **The reviewer verifies the datasets** against the registry first, then writes its own code from the plan's method, in its own words, and runs it once.
3. **Compare figure by figure**: a table of each figure, the report's value, the re-derived value, and agree or differ. Agree means equal to the precision the report states.
4. **For each difference**, find the cause: the plan was ambiguous, the original script was wrong, or the re-derivation was wrong. Say which, with the line or the input that shows it. A difference in the original is fixed in the report with a dated note; the verdict is re-stated if it moves.
5. **Report** in `docs/research/<date>-independent-check-<test ID>.md`: the verdict (*all agree*, *agree after fixes*, or *does not reproduce*), the table, every difference and its cause, and anything the reviewer would have done differently. Link it from the test report and the tracker issue.

A figure that doesn't reproduce isn't a result yet, whatever its test said.
