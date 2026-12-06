# TR-NNN plan: {{the question, in one line}}

**Written:** YYYY-MM-DD, **before anything was computed**. The commit that adds this file is the proof.
**Status:** Draft | Approved by the owner YYYY-MM-DD | Run YYYY-MM-DD (report: `TR-NNN-<slug>.md`) | Withdrawn (why)
**Tracked in:** #nn. **Serves:** REQ-… or the register entry it could change.

## The question

What this test answers, in plain words, and which number in force (`docs/model-register.md`, its tier) it could change. If it changes nothing either way, say why it's worth running.

## Data

| Dataset (registry ID) | Rows or files | Used before? | Locked? |
|---|---|---|---|
| … | … | No / Yes, by TR-… (what that costs) | No / Yes: this spends question N |

Which kind of data the result rests on: real observations, modelled values, or a mix.

## Method

Exact steps, so a separate reviewer could reproduce it without the script: filters, the unit of observation, how each outcome is scored, and which costs are counted.

## What counts as a pass

Fixed now, before the run. For each comparison: the measure, the bar (for example, t at least 3), and the minimum count below which there's no verdict.

| # | Comparison | Bar | No verdict below |
|---|---|---|---|
| 1 | … | … | … |

**Comparisons made:** N. The best of several must clear … or be confirmed on ….

## What each outcome changes

| Outcome | Then |
|---|---|
| Passes | Independent re-derivation, then the owner decides whether … |
| Fails | Nothing changes; the report says so; … stays a candidate scored forward |
| No verdict | … |

## Built and tested before the run

The analysis was built and tested on made-up data (`tests/…`). Anything the plan left open and the build had to fix is listed here, dated, **before** the run.
