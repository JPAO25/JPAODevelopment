# Technical debt

Debt is any shortcut the project knows it will have to pay back: code, tests, docs or infrastructure that's worse than the standard, on purpose or by accident. Unrecorded debt grows interest nobody sees.

## The register

Each project keeps `docs/tech-debt.md`, one row per item:

| Column | What goes in it |
|---|---|
| ID | `TD-nn`, never reused |
| Debt | What's worse than the standard, and where (a path) |
| Cost of keeping it | What it costs now: slower changes, a risk, a manual step, a flaky test |
| Fix | The smallest change that pays it back |
| Owner | One person |
| Review by | A date, at most 90 days ahead |

## Rules

1. **Record it when you take it on.** A shortcut taken in a pull request adds its row in the same pull request.
2. **Every row is reviewed by its date**: fixed, re-dated with a reason, or turned into an accepted exception (`process/adoption-profiles.md`). A row past its date fails the check.
3. **Pay it back in small pieces**, alongside feature work in the same area, rather than in a big rewrite. A rewrite is an ADR.
4. **Rank by cost of keeping it**, not by how ugly it is. Debt in code nobody changes is cheap; debt in the hottest file is expensive.
5. **Security debt is a risk, not debt.** It goes in the risk register with its severity and deadline (baseline rule 23), and the debt register links it.
6. **A sweep reports new candidates**: the **consistency-sweep** skill lists what it found and the owner decides what's recorded.

## Enforced by

The stack adapter's engineering guard checks every row of `docs/tech-debt.md` has an owner and a review date that hasn't passed. Recording debt when it's taken on is checked in review.
