# Contributing

Thanks for taking a look. This repository is a playbook: eight Claude skills in `skills/`, versioned together. Ideas, fixes and questions are welcome.

## Suggesting a change

1. **Open an issue first** for anything bigger than a typo: say what you'd change and why. Use the "Idea or change" template.
2. **Fork, branch, change.** Follow the rules in [`AGENTS.md`](AGENTS.md). In short:
   - keep the skills project-independent (no project names, handles, dates or secrets);
   - a skill refers to another skill by its name;
   - a new or removed template goes in `skills/new-project/files.json`.
3. **Run `./scripts/selftest.sh`.** It needs Node 20+, Python 3 and git, and it must pass. For a docs-only change, `./scripts/selftest.sh --quick` checks versions, skills and links in seconds. CI picks the right one for your pull request.
4. **Open a pull request** using the template. If your change should ship as a new playbook version, say whether it's a patch, minor or major change. The maintainer bumps `VERSION` and writes the `CHANGELOG.md` section when releasing.

## Reporting a problem with a skill

Use the "Problem with a skill" issue template. Say which skill and version (in `skills/project-playbook/VERSION`), what you asked Claude to do, what happened, and what you expected.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
