## What and why

<!-- What this changes, and why. Link the issue if there is one. -->

## Checklist (AGENTS.md)

- [ ] `./scripts/selftest.sh` passes
- [ ] Skills stay project-independent: no project names, handles, dates or secrets
- [ ] A skill refers to another skill by its name, not by a path into its folder
- [ ] `core/` and every `SKILL.md` name no tool, vendor or AI platform; tool-specific steps are in an adapter
- [ ] A changed skill's `skill.json` (and `index.json`) still describe it
- [ ] New or removed templates are in the stack adapter's `files.json` (`sync` or `seed`)
- [ ] Workflows: read-only by default, actions pinned to a commit SHA
- [ ] Suggested version bump: none / patch / minor / major
- [ ] For a release: every `VERSION` file bumped (project-playbook, new-project, each stack adapter), and a `CHANGELOG.md` section that says what projects must do after `--apply`, with an upgrade from the previous version tested

## Testing

<!-- What you ran, and anything checked by hand. -->
