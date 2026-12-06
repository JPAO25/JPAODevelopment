# {{Role}} review: {{what is reviewed}} (branch `…`, commit `…`)

*An independent review: the reviewer didn't write the design and hasn't seen it being built.*

## Verdict: go | go, with conditions | no-go

One paragraph: what's right about the design, how many gaps block it as written, and the kind of fix each needs.

## A. Blocking issues

1. **{{Short title}} (ADR §x.y).** What's wrong, with evidence: `src/file.js:123`, a measurement ("about 65 µs per call on a server CPU; expect 1–2 ms on a low-end phone"), a reproduction.

   **Condition:** the concrete fix, and the test that proves it.

2. …

## B. Should fix

1. …

## C. Nice to have

1. …

## D. What's good and should stay

- …

## E. Claims in the design that are wrong against the code

| Claim (ADR §) | What the code does | Evidence |
|---|---|---|
| … | … | `file:line` |
