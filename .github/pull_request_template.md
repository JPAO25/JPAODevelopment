## What and why

<!-- What this changes, and why. Link the issue if there is one. -->

## Checklist (AGENTS.md)

- [ ] `./scripts/selftest.sh` passes
- [ ] Skills stay project-independent: no project names, handles, dates or secrets
- [ ] A skill refers to another skill by its name, not by a path into its folder
- [ ] New or removed templates are in `skills/new-project/files.json` (`sync` or `seed`)
- [ ] Workflows: read-only by default, actions pinned to a commit SHA
- [ ] Suggested version bump: none / patch / minor / major
- [ ] For a release: `VERSION` bumped in both `project-playbook` and `new-project`, and a `CHANGELOG.md` section that says what projects must do after `--apply`, with an upgrade from the previous version tested

## Testing

<!-- What you ran, and anything checked by hand. -->
