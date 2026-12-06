# Context loading: read only what the task needs

A person or an agent shouldn't read the whole playbook, or the whole project, to do one task. Context is loaded in levels, and each level has a size budget that `scripts/validate.py` enforces, so a single task stays cheap and focused as the playbook grows.

## The levels

| Level | Name | Load | Budget |
|---|---|---|---|
| 0 | Discovery | The playbook's `index.json`: every skill, profile, standard and adapter, one line each | 150 lines |
| 1 | Governance | `core/principles.md`, plus the core standards the chosen skill's contract lists in `context` | 300 lines per skill |
| 2 | Execution | One skill's `skill.json` and `SKILL.md`, or one workflow | 200 lines per skill |
| 3 | Project | The project's `.playbook.json`, `AGENTS.md`, and the project files the skill's `context` names (`project:` paths) | As named |
| 4 | Implementation | The files the change touches, their tests, and their direct dependents | As needed |

Level 1 and Level 2 load together when a skill starts. The one exception is the **project-playbook** skill: it's the entry point to every standard, so its contract lists only the three it always needs, and it reads the others from its "which file for which job" table as each job comes up.

## When to go deeper

Load the next level only when one of these holds, and say which in the work's notes:
- **a dependency**: the change touches something a file outside the current set calls or is called by;
- **uncertainty**: a claim about existing behaviour can't be checked from what's loaded;
- **risk**: the action is tier T2 or T3 (`process/roles-and-go-aheads.md`);
- **size**: the task spans more than one requirement or more than one area of the code.

A localized change still checks its downstream dependents (Level 4): search for callers of what changed rather than reading the codebase.

## Keeping it small

- A standard that grows past about 100 lines is split, and the skill contracts that need only one part list only that part.
- A skill that needs more than its Level 1 budget names fewer standards and points to the rest by name, for loading on demand.
- The index holds one line per entry. Detail belongs in the file it points to.
- On an agent team, each agent's prompt carries pointers, not copies (`process/agent-teams.md`).
