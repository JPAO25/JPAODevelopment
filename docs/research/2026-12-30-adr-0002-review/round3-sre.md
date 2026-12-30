# SRE review, round 3: ADR-0002, agent limits in code (branch `claude/adr-0002-agent-limits`, commit `43c43d7`)

Draft v3, reviewed by a separate session. Points are marked **ran**, **read** or **inferred**.

## Verdict: go, with one condition

All five open findings close. SRE-R3-01 is new and blocks until its replacement words are in rule 5.

## Open findings

| ID | Result | Evidence |
|---|---|---|
| SRE-02 | **Closed** | Rule 5 and §8 now hold all five parts of the condition. The bill-of-materials exception is sound (read). The new "way to merge" words are SRE-R3-01 |
| SRE-R2-01 | **Closed** | §6 puts the ruleset step first (read) |
| SRE-R2-02 | **Closed** | Rule 1 lets the session read the project's own live site, logs and rows (read) |
| SRE-R2-03 | **Closed** | The workflow arrives only with the key. Today's drift script reads only the `files` list (`playbook-drift.mjs:43`, read) |
| SRE-R2-04 | **Closed** | §10 has dates, triggers and a 90-day limit. The status report shows overdue checks (read) |

## New findings

### SRE-R3-01: a pull request the owner opened, or pushed to last, can't merge (rule 5). Blocking

Rule 5 says "no ruleset can ask for" approval there. A ruleset can, and then nobody can give it (inferred). Rule 5 itself requires approval on every path. The stacks' setup steps also require approval of the most recent push (`adapters/stack/agent-bot/skills/new-project.md:26`, read). The last pusher can't approve (resolution, DEV-R2-02, read).

So the owner is stuck in two cases:
- **The owner writes the urgent fix**, say because the agent's account is down.
- **The owner pushes the settings file,** as §9 says for an upgrade. A rollback removes the same file.

**Replacement words**, for the whole bullet "The owner always has a way to merge":

> - **The owner always has a way to merge.** The agent's account opens an urgent fix and pushes last, so the owner can approve it. If the owner opened it or pushed last, nobody can: the agent's account opens it again, or the owner stops requiring approval, merges, and requires it again. Where the agent uses the owner's account (D4), the ruleset doesn't require approval: the summary says "no separate approval", and the owner's merge is the only yes. If the job breaks, the owner stops requiring it for a while. The status report says whether each is required.

**Proof:** in §10's rollback hand check, the owner makes the settings-file change, and the pull request still merges.

### SRE-R3-02: some checks are too heavy to repeat every 90 days (§10). Not blocking

These include a full rollback and a branch-attested `.skill` file. A solo owner will probably skip them, then the short checks too (inferred).

**Replacement words**, for "It is repeated every 90 days, and after a change to the agent's account, a connector, a ruleset, the Release workflow or a surface in use.":

> The rollback and the branch file are repeated only after a change to the record or Release workflow. The rest are repeated every 90 days, and after a change to the agent's account, a connector, a ruleset, the Release workflow or a surface in use.

## The three questions

- **Can an urgent fix always merge?** Not as written: SRE-R3-01. With a broken record job, yes: the owner stops requiring it (read).
- **Does the rollback order work?** Yes, once SRE-R3-01 is fixed. With today's guard, removing four new keys fails. Removing them with dated exceptions passes, and a later pull request can drop the exceptions (ran). The rollback's merge has no record workflow, so the ruleset step must come first (ran).
- **Will the owner follow the triggers?** The release trigger, yes: the skill carries it. The change triggers rely on memory. The 90-day date and the status report catch what is missed, if the owner asks for one (inferred).

## What was run, and what wasn't

Ran in `/tmp`: the agent-bot guard's opt-in functions on four rollback records, and a scratch Git revert merged with a newer `main`. Not checked: a live ruleset, a real rollback or a hosted session. GitHub's documentation couldn't be opened from here, so its approval behaviour is inferred.
