# Developer review: ADR-0002, agent limits in code (draft v3, commit `43c43d7`), round 3

## Verdict: go, with conditions
All ten open findings are closed. Nothing blocks. Version 3 adds two small gaps in rule 5.

Experiments used copies under `/tmp`. I didn't read the other round 3 reports.

## 1. Open findings

| ID | Now | Evidence |
|---|---|---|
| DEV-03 | Closed | Exception 2 covers the bill of materials (read). DEV-R3-02 is a smaller gap there |
| DEV-R2-01 | Closed | **Ran** a prototype on all three stacks: an upgraded v3.0.0 project got a config that parses and holds its own stack's values. The project's record stored none of them |
| DEV-R2-02 | Closed | **Ran:** a pin or package change fails the bill's check, and passes after one commit to that file only |
| DEV-R2-03 | Closed | "Docs other than control files", and "only such docs" since the review (read) |
| DEV-R2-04 | Closed | Clean merges from `main` are allowed (read) |
| DEV-R2-05 | Closed | A revert names its pull request, a fix its incident; a recorded review closes the item (read) |
| DEV-R2-06 | Closed | For Codex, a missing shipped line fails; the rest is reported as not read (read) |
| DEV-R2-07 | Closed | Step 6 ends on fixtures and scaffolds; the blocked merge is a hand check (read) |
| DEV-R2-08 | Closed | Rules come "from the base when it can" (read) |
| DEV-R2-09 | Closed | Rule 10 is its own step; step 2 covers job limits (read) |

## 2. New findings

**DEV-R3-01, should fix: opting in to the record check fails Check on two stacks (rule 5).** The CI page is a `seed` file, so it doesn't name the new workflow.
**Ran:** after the opt-in, agent-bot and python-service each failed "the CI page names every workflow". Naming the file there made both pass. The hosted stack only warns (`docs.test.mjs:131-136`). Not blocking: it fails loudly, only after the opt-in.
**Replace** "The opt-in step sets both." **with** "The opt-in step sets both, and names the workflow on the project's CI page."

**DEV-R3-02, should fix: the bot exception is narrower than a normal bot update (rule 5).**
- A lock file also changes checksums, addresses and indirect packages, not "only versions" (inferred).
- Merging `main` into the bot's branch adds a second commit that isn't the bot's. **Ran:** the merge was clean and the bill still correct, but the words refuse it.

Not blocking: recreating the bot's branch avoids the second case (inferred).
**Replace** exception 2's first two sentences **with** "only versions in dependency files, their lock files, action pins and the regenerated bill of materials changed. Every commit is the bot's or a clean merge from `main`, except one that changes only that bill, which `guard:sbom` proves."

## 3. The points asked about

**Separate list for opt-in files (rule 2): works.** Ran from v3.0.0. The last row ran on agent-bot only, the others on all three stacks.

| Pass | Result |
|---|---|
| Old script | New script arrived; no opt-in file; nothing pending |
| New script, no key | Nothing written |
| New script, keys set | Both files written, one from the stack's list and one from the AI adapter's |
| Project with its own agent config | Kept unchanged; nothing pending |

The self-test reads only the main list (`selftest.sh:57-63`), so step 5 must teach it the new one.

**One non-bot commit (rule 5): sound.** The bill is compared exactly, and its generator can't change in the same pull request (read). The shipped ruleset wants the latest push approved, so the agent's account must push that commit, not the owner. The requirement must say so.

**Can each step merge alone?** Yes, in order (inferred).

- Steps 1, 2, 4 and 7 stand alone. In projects, step 1's new case only warns: its key arrives in step 2.
- Steps 3 and 5 need step 2: its guard, and its `adapters/ai/` coverage.
- Step 6 needs step 5's list, and DEV-R3-01.

The quick self-test passes on this branch (ran).
