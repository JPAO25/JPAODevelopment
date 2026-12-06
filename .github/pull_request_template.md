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
- [ ] A work PR: `VERSION` unchanged; lines under `## Unreleased` in the changelog, with what projects must do after `--apply`; suggested bump: patch / minor / major
- [ ] A release PR: every `VERSION` file and contract `version` bumped once; `## Unreleased` turned into `## vX.Y.Z` with one merged "After upgrading" list; an upgrade from the last released version tested
- [ ] Targets `main` (a stacked PR is retargeted to `main` before it's merged)

## Testing

<!-- What you ran, and anything checked by hand. -->
