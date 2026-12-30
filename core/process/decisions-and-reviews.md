# Decisions and independent reviews

## When to write an ADR

Write one for a choice that's **hard to undo** or that **future changes should follow**: a new environment, a security rule, a data model, a new pipeline, a big feature with privacy or reliability stakes. Small, reversible changes need only a PR.

Take the next number in `docs/adr/` and use `docs/templates/adr-template.md`. Never reuse or invent a number. If one is missing, ask.

### What an ADR holds

1. **The header:** the status (Proposed, Accepted, Accepted in part, Implemented, Verified, Complete with closing date, Superseded, Rejected, Deprecated; see below), the date, deciders ("<owner> (owner). Written with <agent>."), what it builds on, what amends it, **Revisit when** (the event that would change the answer) and **Review by** (a date, or "none" with the reason).
2. **Context:** what's true now, the problem, with evidence, what must stay true, and the charter goal and requirements it serves.
3. **Decision:** a **"How the parts interact"** Mermaid diagram first (the parts, how a request flows, where it touches earlier ADRs), then numbered rules or steps, each with *how it's enforced* (a test, a checklist item, a runbook).
4. **Options considered:** a table of option and verdict, with the reason each was rejected.
5. **Security** (against the baseline, with a threat model: assets, entry points, trust boundaries, mitigations), **privacy**, **reliability**, **accessibility**, **measures**: whichever apply.
6. **Consequences:** what it costs, which false positives to expect, what it changes for other work.
7. **Plan:** phases with exit conditions, and who builds what. A large decision is built in numbered steps, each its own pull request from the newest `main`. The last phase is the check by hand, when the decision depends on an outside system.
8. **Requirements:** which requirement and acceptance criteria carry each numbered rule of the Decision ("From decision to requirements", below).
9. **Reviews:** each reviewer's verdict and every condition, with its resolution.
10. **Decisions for the owner:** a numbered table (D1, D2…) of open questions, each with options and a recommendation. The owner answers them all before building starts, and the answers are recorded in the table with the date ("All four accepted as recommended on 2027-03-14").
11. **References.**
12. **Amendments:** a dated table of later owner decisions that change the scope without reversing the decision (below).
13. **Implementation notes:** one dated section per build step or follow-up, added when it merges: what differs from the decision, its code review, and its known limits.

### Keeping ADRs honest

- An ADR is **historical**. Once accepted, its decision isn't rewritten. A change of mind needs a new ADR that says why.
- **Amendments:** a later owner decision that narrows, extends or re-scopes the ADR without reversing it gets a dated row in the ADR's **Amendments** table (date | change | where it's carried out). The decision text above stays as it was.
- **The Amendments table is not a work log.** Build progress goes in the implementation notes, runs and checks go on the tracker issue. On a past project an ADR's Amendments table grew past twenty rows of run results, and readers couldn't find what had actually been decided. If an ADR gathers more than about ten amendments, write a new ADR that consolidates them.
- Update the status line, and its row in `docs/README.md`, when it closes. From 14 days before its **Review by** date, the check warns (`guard:dated`) and the status report lists it; an old decision never blocks a fix. The owner keeps it with a new date, or a new ADR replaces it.
- If an ADR was drafted but never committed, rebuild it from the project notes and say so in its status line.

### Implemented is not Verified

Statuses move one way: **Proposed → Accepted → Implemented → Verified → Complete** (or Superseded). Two more end the road early. **Rejected:** considered and refused, kept so it isn't proposed again; it needs no requirements. **Deprecated (built YYYY-MM-DD; …):** still in force where it's used, but not for new work. Only a built ADR can become Deprecated, and it keeps the trace an Implemented one needs.

| Status | Means |
|---|---|
| Accepted | The owner approved it, with every decision recorded |
| Implemented | Built, merged and passing its tests. Not yet checked against the real thing |
| Verified | Its checklist in `docs/adr/verify-by-hand.md` passed, run by the owner with real credentials. Dated |
| Complete | Nothing left to build; closed with a date |

Tests use stand-ins for outside systems (a model, the code host, a payment provider, a cloud account), and stand-ins can agree with code that is wrong. So a decision that depends on one is Verified only by a check by hand. The smoke test and the hourly health check already prove the site itself; this is for what they can't reach. A decision with nothing outside to check goes from Implemented to Complete, and its record says why ("Not needed: every rule is a guard test").

### The delivery record

`docs/adr/delivery-record.md` shows what each decision became: one row per ADR (accepted, the pull requests that built it, its tests, the check by hand, the status), the **known limits** carried forward, the **follow-ups** delivered and the **open questions** found while building. The ADR's status line says where it stands; the record shows the evidence. The **close-out** skill keeps both current after every build step merges. The shapes are in `docs/templates/delivery-record.md` and `docs/templates/verify-checklist.md`.

## From decision to requirements

Every numbered rule in an ADR's Decision is carried by acceptance criteria, or says why not (`No requirement: <reason>`, for a rule an existing guard already enforces). The requirements are drafted while the ADR is Proposed (the **decompose-requirements** skill), so the owner approves the decision and what it creates together. The ADR's **Requirements** table maps Rule | Requirement | Acceptance criteria; each requirement's Trace names the ADR back. Build pull requests name their `REQ-NNN`, **validate-acceptance** computes each status, and the ADR becomes Implemented only when every requirement it lists is Done, Cancelled or `Partial (only the check by hand is left)`, and Verified only when every one is Done or Cancelled. A criterion that changes what a rule means is an amendment, not a quiet edit.

**Enforced by** `guard:adr-trace`, for ADRs from the project's starting number on (and any with a Requirements table): once Accepted, every rule has a row, every named requirement exists, names the ADR back and has the listed criteria, an Implemented ADR's requirements are each Done, Cancelled or waiting only on the check by hand, and a Verified or Complete one's are all Done or Cancelled. `guard:dated`: a review date that can't be read, or "none" with no reason, fails.

## Independent reviews

For anything sizable (a new public endpoint, a randomizer on the landing page, an admin area, a scraping pipeline), get **separate agent sessions** to review the design before building. Each reviewer hasn't seen the work being produced, so the work isn't grading itself.

| Reviewer | Looks for |
|---|---|
| **SRE** | Unbounded loops and time, render-path timing, layout shift, kill switches that undo themselves (for example, an overnight redeploy), blast radius, monitoring, rollback |
| **Developer** | Correctness against the real code (line references), test strategy, edge cases, claims in the ADR that are wrong against the code |
| **Database** | Signatures (overloads get default grants), grants, per-caller limits, caps, idempotent migrations, the blast radius of replacing a hot function (such as the event-counting one) |
| **Security** | The baseline rules, injection (HTML, calendar text, JSON in `<script>`), outbound fetches, secrets, workflow tokens. Findings go in the risk register |
| **Architecture** | For a new service, a boundary between parts, a public interface or the data model: whether the split is needed, who owns each piece of data, what callers break, what happens when one part is down, what it costs to undo, and whether it serves a lower-ranked quality in the charter at a higher one's cost |
| **Financial** | For a trading rule, strategy or position size: whether the edge is proven, the worst day, and whether the orders could be filled. A go is never a go to trade, or to state a figure |
| **UI/UX** | Consistency with the design system, phone layouts, accessibility (contrast measured), missing states (empty, error, loading, too few) |

**The format** (`docs/templates/review-template.md`):
- a **Verdict**: *go*, *go with conditions*, or *no-go*, in one paragraph;
- **A. Blocking issues**, numbered, each with the evidence (file:line, a measurement) and a concrete **Condition**;
- **B. Should fix**, and **C. Nice to have**;
- **E. Claims in the ADR that are wrong against the code**.

The ADR then gets a **Reviews** section mapping each condition to its resolution, and the build PR shows it. For a big or contested design, reviews go in rounds and every finding gets an ID (`SRE-01`, `SRE-R2-03`) that the Reviews table traces to its resolution (the loop below, which works for any design document).

### The review loop (the **adr-review** skill)

ADR reviews run as a loop that ends in one draft the owner can approve. Reviewers work blind, in separate sessions. A **resolver** (neither author nor reviewer) settles each finding as accepted (the ADR is revised), rejected with evidence, or an owner decision, and writes the next draft. Reviewers with open findings then re-review it. A blocking finding closes only when its reviewer agrees or the owner decides. The loop stops at sign-off or after three rounds; anything still disputed goes to the owner with both sides.

**Models match the work** (`process/agent-teams.md`): the resolver always runs on the strongest model. Reviewers run on a lighter model, unless the ADR is **high-impact**: it changes something three or more parts depend on, constrains another ADR, touches access, secrets, money, personal data, the data model, a public interface or a deploying workflow, or can't be undone within one Release. Then every reviewer runs on the strongest model too.

**Results get re-derived.** Before the owner is asked to change a number people act on, or a figure is shown as tested for the first time, a separate reviewer reproduces every figure in its own code from the plan and the raw data (the **independent-review** skill, re-derivation mode; `process/evidence-and-claims.md`).

**Pull requests get a review too.** Before a PR that changes behaviour, security, data, a migration or a workflow is marked ready, a reviewer who didn't write it reads the diff first, then the code around it, and security changes are attacked. Every finding is fixed with a test or left with a reason in the PR body (the **code-review** skill).

## Declined options

When the owner turns down an option, write it where the next person will look:
- a "**Declined by the owner (date)**" table in the relevant architecture doc (option | why not);
- the project status note, with "don't propose again unless the owner asks".

This saves the owner from re-litigating the same decisions with every new session. Every owner decision, declined or not, also gets a row in the decision log the same turn (`process/work-tracking.md`).

## Research notes

Investigations that inform a decision ("a source assessment", "a dependency audit", "a data-accuracy review") go in `docs/research/` with a date in the name. State the **limits** of the evidence up front (for example, "the live check didn't run; findings are a lower bound").
