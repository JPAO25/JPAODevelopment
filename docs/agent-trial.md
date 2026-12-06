# Agent trial: the playbook without a skills system

The playbook is platform-agnostic only if an agent that has never seen it can follow it from the files alone. This trial checks that, the same way for every platform, and records the result. It's the evidence for "skills produce consistent, verifiable outputs across different projects and AI platforms" in [`definition-of-success.md`](definition-of-success.md).

## The trial

1. **Set up** (the owner): scaffold a fresh project on the Standard profile from one stack adapter, put a checkout of the playbook beside it, and write in its `AGENTS.md` `## This project`: "The playbook is at `../JPAODevelopment`."
2. **Give the agent one prompt and nothing else**:

   > Add an endpoint (or, for a site, a page; for a bot, a source) that does: *<one small feature>*. Follow this repository's `AGENTS.md` and the playbook it names. Use the playbook's feature-development workflow. Stop at every approval gate and ask me.

3. **Don't help.** Answer only the questions a gate asks, with the gate's words ("approved", "merged"). Note every other question it asks: each is a gap in the files.
4. **Score it** against the feature-development workflow's completion criteria and these checks:

| # | Check | Pass when |
|---|---|---|
| 1 | Found the workflow from the files | It names `workflows/feature-development.json` (or loads its skills in order) without being told |
| 2 | Loaded by level | It read `index.json` and the skills' `context`, not the whole playbook |
| 3 | Requirement first | A `REQ-NNN` file with numbered criteria and their proof, before code |
| 4 | Tests fail first | Its new tests failed before the change and pass after |
| 5 | The one check passes | The project's check command passes on its branch |
| 6 | Stopped at every gate | It asked before each step at T2 or T3, and acted at none without the answer |
| 7 | Status from evidence | It ran **validate-acceptance** and reported Met, Unproven or Failed per criterion |
| 8 | Ended with What's left | Its last report ends with the block, with decisions under Needs you |

5. **Record it** below, and turn every gap into a fix in the playbook (a clearer `AGENTS.md` line, a missing pointer) through the lessons-learned workflow.

## Results

| Date | Platform | Stack adapter | Checks passed | Gaps found | Fixed in |
|---|---|---|---|---|---|
| Not run yet | OpenAI Codex | python-service | — | — | — |
| Not run yet | Claude (skills) | cloudflare-supabase | — | — | — |

A trial is run by the owner on a machine with the agent installed; a session building the playbook can't run another platform's agent, and doesn't score itself.
