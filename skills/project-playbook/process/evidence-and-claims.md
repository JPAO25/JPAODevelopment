# Evidence and claims: when the product states a number

Some products state numbers people act on: a probability, a forecast, a score, a rate, a model's estimate. For those, the code can pass every test and the number can still be wrong. This page is how such a number earns its place, how it's shown, and how it's allowed to change. It applies to any project whose `## This project` section says it states figures users act on. Other projects can skip it.

The short version: **plan the test before you look, run it once, keep the failures, have someone else reproduce it, show every figure with its evidence, and change a number in force only by a path fixed in advance.**

## Every figure carries its evidence

| Rule | Why | Minimum |
|---|---|---|
| **A figure is shown with its evidence status**: Tested (with the test's ID), Untested, or Estimate, and its worst case where there is one | A bare number reads as a promise | The page shows the label next to the figure; a test checks every figure has one |
| **An untested figure never looks like a tested one.** No green, no bold, no "proven" or "success rate" wording for something no test earned | People read colour and position before words | A design-system rule and a guard on the label |
| **Say which kind of data a result rests on**: real observations, modelled values, or a mix | Modelled inputs can agree with a wrong model | One line in each report and on the page |
| **A rating grades the evidence, never the thing.** "Well tested" or "untested", not "good" or "bad" | It keeps the claim to what was tested | Wording rule in the design system |
| **Every figure quoted in a doc reproduces from saved results.** A guard reads the saved result files and checks each quoted number | On a past project a figure in the docs drifted from its own report for weeks | A validation script in `npm run check` (or the project's one command) |

## A test is planned before anything is computed

1. **Write the plan first** (`docs/templates/test-plan.md`) and commit it **before** a single result is computed: the question, the data, what counts as a pass, how many comparisons it makes, and what each outcome would change. The commit's date is the proof.
2. **Use data no earlier test has used**, or say plainly in the plan that it's reused and what that costs.
3. **Get the owner's approval** of the plan when it could change a number in force.
4. **Build and test the analysis on made-up data** first. Read the real data only for the one run.
5. **Run it once.** The report (`docs/templates/test-report.md`) states the result against the bar fixed in the plan.
6. **A failed first run stays in its report.** A re-run with a changed method is a new plan, with its own ID and the reason for the change.
7. **Count the comparisons.** Every report states how many it made. The best of several must clear a stricter bar, or be confirmed on a second dataset.
8. **A new signal enters only as a planned test**, never as a tweak made after seeing a result.

## Hold some data back

Keep one dataset (or a slice of it) **locked**: never computed from during development, read only for a confirmation run, and **once per question**. Record in the dataset registry which questions have used it (`runbooks/test-datasets.md`). When it's spent, the next confirmation needs a new locked set.

## Someone else reproduces it

Before the owner is asked to change a number in force, **a separate reviewer re-derives every figure in its own code**, from the plan and the raw data, without the original script (the **independent-review** skill, re-derivation mode). A figure that doesn't reproduce isn't a result yet. The same applies to any figure that will be shown as Tested for the first time.

## The register: what's in force

`docs/model-register.md` (from `docs/templates/model-register.md`) lists **every number in force** with its value, tier, the rule or code that holds it, its evidence and its date. The product carries a **model version** (M1, M2…), bumped whenever a registered number changes, and stamps it on every figure it records, so a past result can be judged against the model that made it.

| Tier | Means | Changes by |
|---|---|---|
| **1** | A wrong value changes a figure users act on | The full path below |
| **2** | Changes a rating, an order or an estimate | A planned test and the owner's decision |
| **3** | A display or house default | An ordinary PR |

Where the product is code, the register lives in the code (one table, with a test that each entry has evidence), and the doc is generated from it or checked against it.

## Changing a number in force

A tier 1 number changes **only** when a trigger fixed in advance is met:
- a planned test passed on unused data, **or**
- the forward record (below) has crossed its count and a challenger beats the number in force by the margin set in advance;

**then** an independent re-derivation agrees, **then** the owner decides. Anything else is a **candidate**: recorded, scored, not used. Never change a number on the day you see a result.

## Challengers are scored forward

Candidates that lost or haven't been tested yet are **scored on live results beside the number in force**, without being shown as the answer. Each review opens by itself when its count is reached (label `waiting-on-data`, `process/work-tracking.md`). This makes the forward record the main test over time, and it's the honest way to keep an idea alive without using it.

## Where the files go

Test plans and reports go in `docs/tests/` as `TR-NNN-preregistration.md` and `TR-NNN-<slug>.md`, from `docs/templates/test-plan.md` and `docs/templates/test-report.md`. Each test gets one tracker issue with the `model` label, opened when its plan is committed and closed when its report is in.

## Datasets

Test data is referenced, not stored: registered with checksums, mirrored privately, verified before every use and never committed. See `runbooks/test-datasets.md`.

## The changelog

For a project that states figures, every changelog line ends with whether a stated number changed: "No number changed", or which one and from what to what (`process/sop-versioning-and-changelog.md`).

## Where this came from

On a past project with dozens of planned tests, the planning discipline held up well against published practice; the weak spot was how a number in force was changed. One value had been moved on the day of a test, on reused data, after seeing the result. The register, the change triggers, the held-back data and the independent re-derivation were added to close that gap, and the next tier 1 change went through all of them.
