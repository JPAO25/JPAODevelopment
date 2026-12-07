# ADR-0001 review (adr-review skill)

**ADR:** `docs/adr/0001-sdlc-practices-from-five-role-review.md`, branch `adr-0001-sdlc-practices`.

**Impact: high.** The ADR changes guards in every stack adapter, the Release workflow, the database fingerprint and migrations (data model), dependency intake (supply chain) and the agent's permissions (access). By the standard in `core/process/decisions-and-reviews.md`, every reviewer and the resolver run on the strongest model.

**Roles:** software developer, security, SRE, database, software architect (in place of UI/UX: the ADR changes no interface, and the review it rests on had an architect).

**Owner decisions answered before review:** D1, D2 and D3 (2026-12-06), as recommended.

| Round | Sessions | Model | Outcome |
|---|---|---|---|
| 1 | developer, security, SRE, database, architect (blind) | Opus | All five: go with conditions. 91 findings; resolved in `round1-resolution.md` (87 accepted, 4 owner decisions: D7, D8, D9). Draft v1 kept as `draft-v1.md`; draft v2 is the ADR in place |
| 1, resolve | resolver | Opus | Draft v2: ADR-0001 decides Release A; ADR-0002 to ADR-0004 named for Releases B to D. Kept as `draft-v2.md` |
| 2 | developer, security, SRE, database, architect (fresh sessions) | Opus | All five: go with conditions. 11 round-1 findings still open, 40 new (12 blocking) |
| 2, resolve | resolver (a new session) | Opus | `round2-resolution.md`: 46 accepted, 0 rejected, 5 owner decisions (D8: SRE-01, SEC-R2-07, SRE-R2-07; D9: SEC-01, SEC-R2-08). Draft v3 is the ADR in place, shorter (283 lines). Round 3, the last, pending |
