# ADR-0002 review (adr-review skill)

**ADR:** `docs/adr/0002-agent-limits-in-code.md`, branch `claude/adr-0002-agent-limits`.

**Impact: high.** It touches agent access to production, workflow tokens, the release supply chain and every stack adapter. By `core/process/decisions-and-reviews.md`, every reviewer and the resolver run on the strongest model.

**Roles:** developer and security (always); SRE (workflows, upgrade, rollback). No database, financial or UI change.

| Round | Sessions | Model | Outcome |
|---|---|---|---|
| 1 | Developer, security, SRE (blind) | Opus | All go, with conditions: 46 findings, 16 blocking ([resolution](round1-resolution.md)) |
| 2 | The same roles, fresh sessions | Opus | All go, with conditions: 3 left open, 22 new, 6 blocking ([resolution](round2-resolution.md)) |
| 3 | The same roles, fresh sessions | Opus | Developer: nothing blocking. Security and SRE: one blocking finding each ([resolution](round3-resolution.md)) |
| Confirmation | Security, SRE | Opus | Both confirmed the changed lines ([security](round3-confirm-security.md), [SRE](round3-confirm-sre.md)). SEC-01 goes to the owner as D4 |

A separate Opus session resolved each round. Every session was told to change nothing but its own files. Nothing was tried on the live code host or a cloud account.

**After the last round,** `main` moved: #70 merged, with the re-run check that SEC-R2-01 asked for. The ADR's §1 and step 1, and the requirements' dependencies, were updated to say so. No rule changed.

**The owner's answers, 2026-12-30:** D1 (a), D2 (b), D3 (a), D4 (1) (b) and (2) (a), D5 (b). D2, D4 (1) and D5 went against the recommendation, so rules 1 and 5 and the requirements were changed to match after the review. The reviews above read the earlier text.

**After the answers,** a fresh Opus session checked the changed rules against them. It found six errors, all fixed: mostly places that still promised owner-only control where D4 accepts the risk.
