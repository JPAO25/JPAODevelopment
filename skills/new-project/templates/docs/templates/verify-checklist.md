# Checks to do by hand

Tests use stand-ins for the outside systems a decision depends on: a model, GitHub, a payment provider, a cloud account. These checklists close that gap, one per decision, run by the owner with real credentials. The smoke test and the hourly health check already cover the site itself; this list is for what they can't reach. Copy this file to `docs/adr/verify-by-hand.md` if the project doesn't have one yet, and add one section per checklist below.

**When a step doesn't do what it says, stop and note the step number and what you saw. That is the finding.**

| Checklist | ADR | Status |
|---|---|---|
| [X](#x-adr-nnnn-what-is-checked) | NNNN | Not run yet |

---

## X. ADR-NNNN: what is checked

About half an hour or less. Use throwaway resources and credentials scoped to them alone.

### Before you start

| You need | Notes |
|---|---|
| … | … |

### Steps

| # | Do | Expect |
|---|---|---|
| X1 | One action | The exact line, page or state that proves it |
| X9 | Clean up | What must be gone afterwards |

### The same steps as commands

```sh
# X1
…
```

### Record

- Versions, operating system, and the outside service or model used.
- For each step: passed, or what happened.

When every step passes, the **close-out** skill marks the ADR Verified and dates its row in the delivery record.
