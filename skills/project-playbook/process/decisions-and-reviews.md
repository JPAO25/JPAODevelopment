# Decisions and independent reviews

## When to write an ADR

Write one for a choice that's **hard to undo** or that **future changes should follow**: a new environment, a security rule, a data model, a new pipeline, a big feature with privacy or reliability stakes. Small, reversible changes need only a PR.

Take the next number in `docs/adr/` and use `docs/templates/adr-template.md`. Never reuse or invent a number. If one is missing, ask.

### What an ADR holds

1. **The header:** the status (Proposed, Accepted, Accepted in part, Complete with closing date, Superseded), the date, deciders ("<owner> (owner). Written with Claude."), what it builds on, and what amends it.
2. **Context:** what's true now, the problem, with evidence, and what must stay true.
3. **Decision:** numbered rules or steps, each with *how it's enforced* (a test, a checklist item, a runbook).
4. **Options considered:** a table of option and verdict, with the reason each was rejected.
5. **Security** (against the baseline), **privacy**, **reliability**, **accessibility**, **measures**: whichever apply.
6. **Consequences:** what it costs, which false positives to expect, what it changes for other work.
7. **Plan:** phases with exit conditions, and who builds what.
8. **Reviews:** each reviewer's verdict and every condition, with its resolution.
9. **Decisions for the owner:** open questions, each with options and a recommendation.
10. **References.**

### Keeping ADRs honest

- An ADR is **historical**. Once accepted, its decision isn't rewritten. A change of mind needs a new ADR that says why. You may add a short dated note: "*Changed 2027-03-14:* …".
- Update the status line, and its row in `docs/README.md`, when it closes.
- If an ADR was drafted but never committed, rebuild it from the project notes and say so in its status line.

## Independent reviews

For anything sizable (a new public endpoint, a randomizer on the landing page, an admin area, a scraping pipeline), get **separate agent sessions** to review the design before building. Each reviewer hasn't seen the work being produced, so the work isn't grading itself.

| Reviewer | Looks for |
|---|---|
| **SRE** | Unbounded loops and time, render-path timing, layout shift, kill switches that undo themselves (for example, an overnight redeploy), blast radius, monitoring, rollback |
| **Developer** | Correctness against the real code (line references), test strategy, edge cases, claims in the ADR that are wrong against the code |
| **Database** | Signatures (overloads get default grants), grants, per-caller limits, caps, idempotent migrations, the blast radius of replacing a hot function (such as the event-counting one) |
| **Security** | The baseline rules, injection (HTML, calendar text, JSON in `<script>`), outbound fetches, secrets, workflow tokens. Findings go in the risk register |
| **UI/UX** | Consistency with the design system, phone layouts, accessibility (contrast measured), missing states (empty, error, loading, too few) |

**The format** (`docs/templates/review-template.md`):
- a **Verdict**: *go*, *go with conditions*, or *no-go*, in one paragraph;
- **A. Blocking issues**, numbered, each with the evidence (file:line, a measurement) and a concrete **Condition**;
- **B. Should fix**;
- **C. Nice to have**;
- **E. Claims in the ADR that are wrong against the code**.

The ADR then gets a **Reviews** section mapping each condition to its resolution, and the build PR shows it.

## Declined options

When the owner turns down an option, write it where the next person will look:
- a "**Declined by the owner (date)**" table in the relevant architecture doc (option | why not);
- the project status note, with "don't propose again unless the owner asks".

This saves the owner from re-litigating the same decisions with every new session.

## Research notes

Investigations that inform a decision ("a source assessment", "a dependency audit", "a data-accuracy review") go in `docs/research/` with a date in the name. State the **limits** of the evidence up front (for example, "the live check didn't run; findings are a lower bound").
