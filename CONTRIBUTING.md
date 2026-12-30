# Contributing

Thanks for taking a look. This repository is a development playbook: universal standards in `core/`, twenty-one skills with contracts in `skills/`, workflows in `workflows/`, adapters in `adapters/`, and the `jpao` installer (`engine/` in Rust, `terminal/` in Go), versioned together. Ideas, fixes and questions are welcome.

## Suggesting a change

1. **Open an issue first** for anything bigger than a typo: say what you'd change and why. Use the "Idea or change" template.
2. **Fork, branch, change.** Follow the rules in [`AGENTS.md`](AGENTS.md). In short:
   - keep the skills project-independent (no project names, handles, dates or secrets);
   - a skill refers to another skill by its name;
   - `core/` and every `SKILL.md` name no tool, vendor or AI platform (those go in an adapter);
   - a changed skill updates its `skill.json`, and `index.json` if its purpose changed;
   - a new or removed template goes in its stack adapter's `files.json`.
3. **Run `./scripts/selftest.sh`.** It needs Node 20+, Python 3 and git, and it must pass. To change `engine/` or `terminal/`, also install Rust (rustup) and Go; the self-test then runs the `jpao` suite too, and CI runs both on Linux and macOS. For a docs-only change, `./scripts/selftest.sh --quick` checks versions, skills, links and contracts in seconds. CI picks the right one for your pull request.
4. **Open a pull request against `main`** using the template. Add your lines under `## Unreleased` in `skills/project-playbook/CHANGELOG.md`, including what projects must do after upgrading, and say whether you think it's a patch, minor or major change. **Don't change `VERSION`**: the maintainer releases related changes together, in one release pull request (`AGENTS.md`, "Releasing a playbook version").

## Reporting a problem with a skill

Use the "Problem with a skill" issue template. Say which skill and version (in `skills/project-playbook/VERSION`), what you asked the agent to do (and which agent), what happened, and what you expected.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
