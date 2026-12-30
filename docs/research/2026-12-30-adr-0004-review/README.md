# ADR-0004 review (adr-review skill)

**ADR:** `docs/adr/0004-checkable-architecture.md`.

**Impact: high.** The ADR changes guards in every stack adapter, adds a workflow, a development dependency and an input to the Release workflow. Every reviewer and the resolver run on the strongest model.

**Roles:** developer and security (always), SRE (a scheduled workflow, Release), architect (the subject, and the carried blocking finding ARCH-03). Not database or UI/UX: no schema, function or interface changes.

| Round | Sessions | Model | Outcome |
|---|---|---|---|
| 1 | developer, security, SRE, architect (blind) | Opus | Pending |
