# ADR-0001 review (adr-review skill)

**ADR:** `docs/adr/0001-sdlc-practices-from-five-role-review.md`, branch `adr-0001-sdlc-practices`.

**Impact: high.** The ADR changes guards in every stack adapter, the Release workflow, the database fingerprint and migrations (data model), dependency intake (supply chain) and the agent's permissions (access). By the standard in `core/process/decisions-and-reviews.md`, every reviewer and the resolver run on the strongest model.

**Roles:** software developer, security, SRE, database, software architect (in place of UI/UX: the ADR changes no interface, and the review it rests on had an architect).

**Owner decisions answered before review:** D1, D2 and D3 (2026-12-06), as recommended.

| Round | Sessions | Model | Outcome |
|---|---|---|---|
| 1 | developer, security, SRE, database, architect (blind) | Opus | |
