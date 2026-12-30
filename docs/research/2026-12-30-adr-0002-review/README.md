# ADR-0002 review (adr-review skill)

**ADR:** `docs/adr/0002-agent-limits-in-code.md`, branch `claude/adr-0002-agent-limits`.

**Impact: high.** It touches agent access to production, workflow tokens, the release supply chain and every stack adapter. By `core/process/decisions-and-reviews.md`, every reviewer and the resolver run on the strongest model.

**Roles:** developer and security (always); SRE (workflows, upgrade, rollback). No database, financial or UI change.

| Round | Sessions | Model | Outcome |
|---|---|---|---|
