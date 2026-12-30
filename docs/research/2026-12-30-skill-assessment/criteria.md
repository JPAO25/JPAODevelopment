# Assessment criteria (fixed before any assessor started)

Each skill gets 0 to 3 on seven criteria. **0** absent, **1** claimed but not checkable, **2** present with a gap, **3** present and checkable. Every score needs a file:line. A score without evidence counts as 0.

| # | Criterion | 3 means |
|---|---|---|
| C1 | **Purposeful** | One job, a clear trigger, a stated result, and a measure that would show it failing |
| C2 | **Effective** | An agent following only the text gets a correct, verifiable result; steps are in a workable order; claims about scripts, files and other skills are true |
| C3 | **Efficient** | No step, file or session that doesn't change the result; loads only what it needs |
| C4 | **Secure and trusted** | Least privilege, untrusted input treated as data, go-aheads at the right tier, a record someone else can trace |
| C5 | **Scalable** | Works for a one-file repo and a large one, and for stacks beyond the three adapters |
| C6 | **Platform-agnostic** | No tool, model, vendor or code-host feature is assumed; fallbacks exist where a capability may be missing |
| C7 | **Composable** | No other skill claims the same job; handoffs name what is passed; contract and text agree |

**Verdict:** keep, improve, merge into another, split, or retire. "Keep" must be argued as hard as the others: say what would be lost if the skill were deleted.

**Findings:** ID, severity (blocking: following the text gives a wrong or unsafe result; should fix; minor), file:line, what goes wrong with a concrete situation that shows it, the smallest fix. Being long-established is not evidence. Neither is an assessor's taste.
