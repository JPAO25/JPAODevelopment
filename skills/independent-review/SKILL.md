---
name: "independent-review"
description: "Review a design or ADR as an independent SRE, developer, database, security or UI/UX reviewer, with a go / go-with-conditions verdict and evidence. Use before building anything big or hard to undo."
---

# Independent review

Before a sizable or hard-to-undo change is built (a new public endpoint, a randomizer on the landing page, an admin area, a scraping pipeline, a new environment), get one or more reviews from a reviewer who **didn't write the design and hasn't watched it being built**, so the work isn't grading itself. Each review is a file in `docs/research/<date>-<topic>-review/<role>.md`, and the ADR gets a Reviews section mapping every condition to its resolution.

## Pick the roles

| Role | Looks for |
|---|---|
| **SRE** | Unbounded loops and time (cap iterations **and** milliseconds), when code runs relative to rendering, layout shift on the landing page, kill switches that a redeploy or nightly publish silently undoes, blast radius, monitoring, rollback |
| **Developer** | Correctness against the real code (cite file:line), state handling, edge cases, the test strategy, and claims in the design that are wrong against the code |
| **Database** | Function signatures (a new argument makes an overload that gets default public grants), grants restated, per-caller limits and caps, idempotent migrations, the blast radius of replacing a hot function, "nothing applies itself" |
| **Security** | The project's security baseline rule by rule, injection (HTML, JSON in `<script>`, line-based formats like iCalendar), outbound fetches allowlisted and re-checked after redirects, secrets, workflow tokens and triggers. Findings go to the risk register |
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

## After the reviews

- Add a **Reviews** table to the ADR: Reviewer | Verdict | Condition | Resolution (with the PR that resolved it).
- Put anything only the owner can decide under the ADR's "Decisions for the owner", with options and a recommendation.
- The build PR links the reviews and shows each condition met. Once something is built, a follow-up review of rules added after the original review is cheap and often finds one more gap.