# ADR-0004 review (adr-review skill)

**ADR:** `docs/adr/0004-checkable-architecture.md`.

**Impact: high.** The ADR changes guards in every stack adapter, adds a workflow, a development dependency and an input to the Release workflow. Every reviewer and the resolver run on the strongest model.

**Roles:** developer and security (always), SRE (a scheduled workflow, Release), architect (the subject, and the carried blocking finding ARCH-03). Not database or UI/UX: no schema, function or interface changes.

| Round | Sessions | Model | Outcome |
|---|---|---|---|
| 1 | developer, security, SRE, architect (blind) | Opus | All four: go, with conditions. 60 findings, 14 blocking (the analyzer's unread lockfile was raised by all four). Draft v1 kept as `draft-v1.md` |
| 1, resolve | resolver | Opus | `round1-resolution.md`: 56 accepted, 0 rejected, 4 owner decisions. Draft v2 is shorter in scope: five parts cut or put off. Kept as `draft-v2.md` |
| 2 | developer, security, SRE, architect (fresh sessions) | Opus | All four: go, nothing blocking. Every round-1 finding closed (SRE-01 only under D1 (a)). 27 new findings, 14 of them "should fix" |
| 2, resolve | resolver | Opus | `round2-resolution.md`: 27 accepted (2 in part), 0 rejected, no new owner decision. REQ-009 to REQ-011 drafted. No round 3 |
