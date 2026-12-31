## What and why

<!-- What this changes, and why. Link the requirement (REQ-NNN, and the acceptance criteria it meets), the tracker issue, ADR or risk register entry (R-nn) it serves. If this project states figures, say whether a stated number changed. -->

## Security checklist (baseline)

Tick what applies, and explain any "yes" below. Most changes need none of these.

- [ ] **No new public access.** No function newly callable by `anon` or `authenticated`. If there is one, it's on the allowlist in `publicFunctions` in `tests/playbook.config.mjs` with a reason, and it checks a per-address limit (`read_guard`).
- [ ] **New database functions are locked down** in the same migration: revoked from `anon, authenticated` unless meant to be public.
- [ ] **No secrets** in code, data or docs. New secrets go in Supabase Vault or a GitHub environment.
- [ ] **Outbound fetches** go only to allowlisted https hosts, and no address taken from user input or a third-party answer is fetched unchecked.
- [ ] **Data placed in the page** is escaped (`esc()`), and links are http(s) only (`safeUrl()`).
- [ ] **New scripts, styles or connections** are added to the Content-Security-Policy deliberately, and CDN files are pinned with an SRI hash.
- [ ] **Workflows**: no new write permissions beyond the job that needs them; new actions are pinned to a commit SHA.
- [ ] **Migrations** are safe to run more than once, and none has been applied to the live database before merging (unless agreed). **After merge,** the author applies it to staging and records the md5 check in this pull request. Production gets it before a Release, once the owner says yes to it ([applying a migration](../docs/runbooks/migrations.md)).
- [ ] **Registries** (the source registries): every new trusted host is the organizer's own site, opened by a person; the fetch allowlist is regenerated.
- [ ] **Risk register** updated if this adds, closes or changes a risk.

## Docs and design (AGENTS.md)

- [ ] **Built page:** `node scripts/build.mjs` run after changing `src/` or the CSP, so `index.html` matches.
- [ ] **Diagrams:** a new or moved part (service, workflow, table, scheduled job, edge function) is on its page in `docs/architecture/`.
- [ ] **Design system:** colours through palette tokens, page colours in the identity blocks, one shared version of each component, and new rules in their section (`docs/design-system.md`, `tests/design.test.mjs`). New components or patterns are described there.
- [ ] **Words visitors read:** the About page's counting and privacy text changes only with the owner's approval.
- [ ] **Live systems:** after a change to one, the live site is checked (the production addresses and the data file).

## Code review

<!-- Needed before marking ready when this changes behaviour, security, data, a migration or a workflow (the code-review skill). Say "not needed: docs/wording only" otherwise. -->
<!-- N findings: blocking / should fix / minor. Each fixed with a test (name it), or left as it is with a reason. -->

- Reviewed commit:
- Reviewer 1:
- Reviewer 2:
<!-- Name each and what they looked for. Two for control files, workflows, migrations, dependencies, access, interfaces and an agent's instructions; one for the rest. Add when they apply: "Size: why it can't be smaller" (over 400 lines), a line with the reason for each removed or renamed test, its name in quotes, "Urgent: incident #12" for a fix that can't wait for its review. -->

## Testing

<!-- What you ran: npm run check, and anything checked by hand. Say where each check ran (this session, CI, staging, the owner's machine). -->
