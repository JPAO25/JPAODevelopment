## What and why

<!-- What this changes, and why. Name the requirement, ADR or risk it serves, and the tracker issue. -->

## Security checklist (baseline)

- [ ] **No new host** in `config/sources.json` without a supplier assessment and the owner's approval (baseline rule 34)
- [ ] **The guard still holds:** https only, allowlisted hosts on every redirect hop, budgets, items cleaned to known fields
- [ ] **No secrets** in code, data or docs. New secrets go in a GitHub environment
- [ ] **Sandbox only** for any account with real-world effect, unless an ADR says otherwise (baseline rule 36)
- [ ] **The kill switch still stops a run** before anything is fetched
- [ ] Workflows: read-only by default, actions pinned to a commit SHA, a timeout on every job

## Docs and design

- [ ] Diagrams and `docs/architecture/` updated if a part moved; a changelog line if anyone would notice
- [ ] `sbom.cdx.json` regenerated if a package, CI step or CDN file changed

## Code review

<!-- Needed before marking ready when this changes behaviour, security, data or a workflow (the code-review skill). Say "not needed: docs only" otherwise. -->

- Reviewed commit:
- Reviewer 1:
- Reviewer 2:
<!-- Name each and what they looked for. Two for control files, workflows, migrations, dependencies, access, interfaces and an agent's instructions; one for the rest. Add when they apply: "Size: why it can't be smaller" (over 400 lines), a line with the reason for each removed or renamed test, its name in quotes, "Urgent: incident #12" for a fix that can't wait for its review. -->

## Testing

<!-- What you ran: npm run check, and anything checked by hand. Say where each check ran (this session, CI, staging, the owner's machine). -->
