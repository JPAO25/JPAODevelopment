## What and why

<!-- What this changes, and why. Name the requirement, ADR or risk it serves, and the tracker issue. -->

## Security checklist (baseline)

- [ ] **Every new endpoint** validates its input at the edge, returns stable error codes with no internals, limits each caller, and pages its lists
- [ ] **Private by default:** an endpoint without authentication is public on purpose, said here
- [ ] **No secrets** in code, data or docs. New secrets go in a GitHub environment
- [ ] **Sandbox only** for any account with real-world effect, unless an ADR says otherwise (baseline rule 36)
- [ ] **Logs** carry the request ID and hold no request bodies, secrets or personal data
- [ ] Workflows: read-only by default, actions pinned to a commit SHA, a timeout on every job

## Docs and design

- [ ] Diagrams and `docs/architecture/` updated if a part moved; a changelog line if anyone would notice
- [ ] `sbom.cdx.json` regenerated (`python3 scripts/sbom.py`) if a package or CI step changed

## Code review

<!-- Needed before marking ready when this changes behaviour, security, data or a workflow (the code-review skill). Say "not needed: docs only" otherwise. -->

- Reviewed commit:
- Reviewer 1:
- Reviewer 2:
<!-- Name each and what they looked for. Two for control files, workflows, migrations, dependencies, access, interfaces and an agent's instructions; one for the rest. Add when they apply: "Size: why it can't be smaller" (over 400 lines), a line with the reason for each removed or renamed test, its name in quotes, "Urgent: incident #12" for a fix that can't wait for its review. -->

## Testing

<!-- What you ran: scripts/check.sh, and anything checked by hand. Say where each check ran (this session, CI, staging, the owner's machine). -->
