# SRE confirmation, round 3: ADR-0002

Only the changed lines were checked, by reading the final draft. Nothing was run, and no live ruleset was tried.

| ID | Result | Why |
|---|---|---|
| SRE-R3-01 (blocking) | **Confirmed** | Rule 5 no longer says a ruleset can't ask for approval. It says who opens and pushes last, and gives two ways out if the owner did either. One of them, to stop requiring approval, merge and require it again, works when the agent's account is down. Where the agent uses the owner's account, approval isn't required. §9 has the agent's account push the owner's settings-file change. §10's rollback check has the owner change that file, so it proves the case |
| SRE-R3-02 (not blocking) | **Confirmed** | §10 repeats the rollback and the branch file only after a change to the record or Release workflow. The rest keep the 90 days and the other triggers. The production check still follows each release |

**Verdict: go.** The condition from round 3 is met.
