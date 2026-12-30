# Round 1: delivery skills

Assessed 2026-12-30: project-playbook, new-project, assess-codebase, decompose-requirements, plan-implementation. Paths are relative to the repository; `S/` means `skills/`.

**What was run.** In a scratch copy outside the repository: all 19 skills were packaged with `scripts/package.sh`; a project was scaffolded from each of the three stack adapters (all three exited 0 with their checks passing); the Python adapter was run with `--adopt` on a two-file Go repository; and the docs guard was fed test documents. **What wasn't.** The `jpao` engine couldn't be built offline, so everything here about portable projects comes from reading `BOOTSTRAP.md`, `engine/templates.json` and `engine/src/project.rs`. No agent session was run on the skills, so C2 scores rest on walking the text through and on these runs.

## Scores

| Skill | C1 | C2 | C3 | C4 | C5 | C6 | C7 | Total | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| project-playbook | 2 | 2 | 1 | 3 | 2 | 2 | 2 | 14/21 | Improve |
| new-project | 2 | 1 | 2 | 3 | 1 | 2 | 1 | 12/21 | Improve |
| assess-codebase | 2 | 2 | 2 | 1 | 2 | 2 | 2 | 13/21 | Improve |
| decompose-requirements | 3 | 2 | 2 | 3 | 2 | 3 | 1 | 16/21 | Improve |
| plan-implementation | 3 | 1 | 3 | 3 | 2 | 3 | 1 | 16/21 | Improve |

## project-playbook

**Verdict: improve.** Without it, a packaged install has no route from a task to one of the 35 standards, and only this skill ships all of `core/` (`S/project-playbook/skill.json:76`). The routing table (`SKILL.md:69-103`) is the part that earns its place. The rest is largely repeated elsewhere.

| Evidence | |
|---|---|
| C1 | The result is stated (`skill.json:30-38`), but "any change" (`skill.json:7`) overlaps every other trigger, and nothing measures whether routing worked |
| C2 | Every `core/` route resolves; the packaged paths don't (DEL-01) |
| C3 | DEL-03 |
| C4 | Tiers and go-aheads are stated and linked (`SKILL.md:58`, `skill.json:39-47`) |
| C5 | DEL-02 |
| C6 | The text is neutral, but the contract supplies one stack only (`skill.json:67-70`) |
| C7 | It is also the unnamed "build" step in the workflows (DEL-04) |

- **DEL-01, should fix.** `S/project-playbook/SKILL.md:10` says all paths are under the skill's base directory when it's packaged, and line 36 says to pick a workflow. The built package has no `workflows/`, `profiles/` or `schemas/`, and no agent-bot or python-service adapter. An agent with only the installed skill, on a Python project, can find neither the feature workflow nor its stack page. Fix: add `workflows/`, `profiles/` and the missing adapters to the contract's `package`, or say which paths need a checkout; have the self-test check that every path `SKILL.md` names is in the package.
- **DEL-02, should fix.** The skill never mentions a portable project, though the family now installs them. Its validation needs "the PR body completes the security checklist" (`skill.json:36`), and rule 2 assumes staging deploys on merge (`SKILL.md:59`). The portable pull request template has three headings and no checklist (`engine/templates.json`), and a Go command-line tool has no staging. The agent has to invent a checklist or finish with a validation item unmet. Fix: one paragraph saying what applies to a universal-stack record (`.playbook/controls.md` decides), and make the validation item conditional.
- **DEL-03, should fix.** `SKILL.md:14-34` repeats the skill list in `index.json`, which line 46 says to load "always first"; `SKILL.md:56-67` restates principles that line 47 also loads. An agent that fixes one typo reads each list twice. The two skill lists can drift: the validator compares purposes with the index, not with this table. Fix: replace the family table with a pointer to the index, and keep only those rules of the ten that `core/principles.md` lacks.
- **DEL-04, should fix.** `workflows/feature-development.json:33` and other workflows use this skill as the step where code gets written, but it has no build procedure: no "take the next task, make its test pass, stay in its files, open the draft". An agent arriving at that step gets a reading list. Fix: a short "When a workflow sends you here to build" section that names the inputs (the task, its test) and points to `core/process/sop-pull-request.md`.

## new-project

**Verdict: improve.** Without it, nothing connects the scaffolds, the portable installer and the platform setup, and an agent would hand-copy templates and lose the version record that upgrades depend on. The scaffolds work. The text around them describes one of the three stacks.

| Evidence | |
|---|---|
| C1 | Triggers and results are clear (`skill.json:6-39`), but it holds two jobs plus playbook maintenance (`SKILL.md:8,14,54`) |
| C2 | DEL-05, DEL-06, DEL-07 |
| C3 | DEL-08; the "Ongoing" list (`SKILL.md:44-52`) repeats other skills' triggers |
| C4 | Exact plan approved, nothing inferred from project text (`SKILL.md:10-12`, `skill.json:42-47`) |
| C5 | Days 1 and 2 fit one adapter (DEL-06) |
| C6 | The portable route needs no platform, but the package carries only a Linux build of the program (`scripts/package.sh`) |
| C7 | The onboarding workflow calls a mode that the text doesn't have (DEL-05) |

- **DEL-05, blocking.** `workflows/existing-project-onboarding.json:34` sends an existing repository here in "adopt mode". `SKILL.md` never mentions `--adopt`: line 10 sends any request to initialize a repository down the portable route, and line 16 says never to scaffold over initialized files. Situation: onboarding an existing Python service. The agent follows line 10 and installs a portable record; `--adopt` then refuses because `.playbook.json` exists (`adapters/common/scaffold.mjs:32`), and the two record types don't convert (`BOOTSTRAP.md:68`). The project ends up without the stack's guards or upgrade route. The reverse gap is a Go repository: the workflow demands a stack adapter that doesn't exist, and `--adopt` with the Python adapter wrote 52 files, including a Python CI job, without any warning. Fix: open with a three-way choice (new application with an adapter: scaffold; existing repository whose stack has an adapter: `--adopt`; anything else: portable), say that the choice can't be converted later, and make the workflow's step name the portable route too.
- **DEL-06, should fix.** `SKILL.md:35-38` says "Whatever the stack, they set up" a bot, two databases and gated staging, and lines 40-42 say to follow the adapter's Day 2. The agent-bot and python-service pages have no Day 2, no database step, no `production` branch and no Release workflow. Step 4 (line 27) says to set the palette in `tests/playbook.config.mjs`; neither has a palette, and the Python config is `tests/playbook_config.py`. On a bot, the agent looks for steps that don't exist or invents them. Fix: move the database, hosting, palette and production-branch text into the Cloudflare adapter page, and have the skill say "do each day the adapter's page has".
- **DEL-07, should fix.** `SKILL.md:26` says "Fill in the placeholders" that the scaffold lists. That list includes `.playbook/base/…` merge copies, the `{{TZ}}` and `{{ID}}` blanks in playbook-owned document templates, and a `{{}}` inside a Python test (seen in the scaffold output; the search is at `adapters/stack/python-service/new-project.sh:17`). Filling a template blank made the drift report show the file as edited. Filling a base copy went unnoticed by both the playbook test and the drift report, and that copy is the reference for later three-way merges. Fix: exclude `.playbook/`, `docs/templates/` and `tests/` from the search in each `new-project.sh`.
- **DEL-08, should fix.** `SKILL.md:54-58` tells maintainers to bump every `VERSION` along with the template change. `core/process/playbook-versions.md:52` and the repository's `AGENTS.md` rule 2 say a work pull request never changes the version. The section also omits the contract versions, so following it fails `scripts/validate.py`. Fix: delete the section; the standard already covers it.
- **DEL-09, minor.** Line 10 refers to "the packaged bootstrap guide" without naming `BOOTSTRAP.md`, and the contract's `context` doesn't list it or `core/process/adoption-profiles.md`, which step 1 relies on. Fix: name both.

## assess-codebase

**Verdict: improve.** It is the only skill that reads a repository nobody here has seen, and the only one that rates doc claims against the code. Without it, onboarding would start by adding files. security-assessment and tech-debt-review go deeper on their areas but assume the project is already understood.

| Evidence | |
|---|---|
| C1 | One result (`SKILL.md:31`), but two triggers with different needs (DEL-13) |
| C2 | Evidence rules are checkable (`skill.json:34-38`); the rating scale can't express what it finds (DEL-11) |
| C3 | Loads three standards; the second trigger pays for the whole onboarding table (DEL-13) |
| C4 | DEL-10 |
| C5 | No "doesn't apply" rating for a one-file tool (DEL-11) |
| C6 | The text is neutral; its one adapter is a single stack's (`skill.json:64`) |
| C7 | DEL-12; the history scan and dependency check run again in security-assessment (`S/security-assessment/SKILL.md:16`) |

- **DEL-10, blocking.** `SKILL.md:13` tells the agent to install, build and test an unfamiliar repository "in a scratch copy". A copy protects the files, not the machine: install hooks and tests run with the agent's credentials and network. Situation: a repository whose test setup reads a database address from the environment or a committed settings file and truncates tables; running its tests changes a live database, which line 35 forbids without giving any way to prevent it. The family's own installer refuses to run project code for this reason (`BOOTSTRAP.md:43`). Fix: before running anything, read the install hooks and test configuration; run in an isolated environment with no credentials and with the network off after install; if that isn't available, don't run it and record "not run, because…".
- **DEL-11, should fix.** Step 4 (`SKILL.md:15`) allows only Met, Partly or Missing. Who can push the main branch and where secrets live are host settings that a checkout can't show, so the agent must guess. A one-file command-line tool with no staging is marked Missing and gets a backlog item it doesn't need. Fix: add "Unverified, with who can check it" (security-assessment already has it) and "Doesn't apply, with why".
- **DEL-12, should fix.** The report's path is inside the assessed repository (`SKILL.md:31`), but the contract forbids changing that repository (`skill.json:42`) and line 35 forbids commits. On a scaffolded project, adding the report also failed the docs guard until `docs/README.md` listed it. Agents will either break the guardrail or leave the report in a scratch folder where nobody finds it. Fix: write it in the scratch copy, deliver it to the owner, and commit it in the adoption pull request with its index line.
- **DEL-13, should fix.** "Before a large change to code not yet read" (`skill.json:8`) triggers the full onboarding result: a profile recommendation and a playbook table for a project that already has both. Fix: a scoped mode for that trigger: steps 1 to 3 and 5 on the affected area, handed to plan-implementation.
- **DEL-14, should fix.** Step 5 uses "the baseline's severities and deadlines" (`SKILL.md:25`), but `core/security/security-baseline.md` is in neither the contract nor the package. The only adapter listed is the Cloudflare new-project page, which is no help in assessing. An agent with this skill alone makes up the deadlines. Fix: replace the adapter entry with the baseline in `context`, within the Level 1 budget, or name the project-playbook skill as its source.

## decompose-requirements

**Verdict: improve.** Without it, nothing creates numbered criteria with a named proof, and validate-acceptance, the ADR trace guard and test-generation all depend on them. It should give up cutting tasks (DEL-15).

| Evidence | |
|---|---|
| C1 | One job, clear triggers, checkable validation (`skill.json:6-44`) |
| C2 | Steps are in a workable order; one claim about the guard is false when the skill is normally used (DEL-16) |
| C3 | Creates issues that planning will redo (DEL-15) |
| C4 | No code, and acceptance stays with the owner (`SKILL.md:38`, `skill.json:46-50`) |
| C5 | DEL-17 |
| C6 | No tool named; "the tracker" is defined in `core/process/work-tracking.md:3` |
| C7 | DEL-15, DEL-18 |

- **DEL-15, should fix.** Step 6 (`SKILL.md:17`) cuts ordered tasks of "about six files" and line 34 opens an issue for each, but nothing in its context makes the agent read the code. plan-implementation then builds its own ordered task table (`S/plan-implementation/SKILL.md:14-15`) after reading it. Situation: five issues are opened, the plan finds that three are needed, and two stay as noise, because an issue can't be deleted (`core/process/work-tracking.md:22`). From adr-review, the issues are opened for a Proposed ADR that the owner may refuse. Fix: this skill opens one issue per accepted requirement; plan-implementation owns the tasks. Work that fits one small pull request needs no further cut.
- **DEL-16, should fix.** `SKILL.md:28` says the docs guard fails on a rule with no row. For a Proposed ADR, which is the main case (line 22), it doesn't. A Proposed ADR with rule 2 unmapped passed; the same file marked Accepted failed. An agent treats the green check as proof, and the gap appears after the owner approves. Fix: say that the guard checks completeness only from Accepted, and require a count of rules against rows before that; or have the guard report it for Proposed ADRs that have a filled table.
- **DEL-17, should fix.** The contract needs `docs/charter.md` and `docs/templates/requirement.md` (`skill.json:29-30`), and step 5 of the ADR section needs a docs guard. A portable project has none of these; it has a four-column table in `.playbook/requirements.md` (`engine/templates.json`). The package doesn't carry the template either. The agent must guess the format, and validate-acceptance then has to read whatever it chose. Fix: ship the requirement template with the skill and say where requirements go in a portable project.

## plan-implementation

**Verdict: improve.** Merging it into decompose-requirements was considered and rejected: the owner accepts the requirements between the two, and only this one reads the code. Without it, nothing sets a safe order of merges, a rollback per live step or the parallel groups. It is also the shortest of the five at 26 lines.

| Evidence | |
|---|---|
| C1 | One job, one trigger, and validation that would show it failing (`skill.json:33-37`) |
| C2 | DEL-18, DEL-19 |
| C3 | Every step appears in the output (`SKILL.md:12-22`) |
| C4 | No building; security, cost and visible changes go to the owner (`SKILL.md:26`) |
| C5 | Skips one-pull-request work (`SKILL.md:3`), but its output has no place in the docs standard (DEL-21) |
| C6 | Names no tool, and needs only files and tests |
| C7 | DEL-18, DEL-19, DEL-20 |

- **DEL-18, should fix.** Decisions and planning wait for each other. The Definition of Ready needs "a design note or ADR" for anything touching an interface, data or security (`core/process/requirements-and-traceability.md:34`). This skill needs requirements that are already Ready (`skill.json:19`), yet it's the step that decides what needs an ADR (`SKILL.md:13`). Situation: "users can save a search" adds a table. decompose-requirements returns it as not Ready, planning can't start, and nothing writes the ADR. Fix: have decompose-requirements mark "ADR needed" and stop there; make "every needed ADR is accepted" this skill's prerequisite.
- **DEL-19, should fix.** `SKILL.md:13` sends an ADR to independent-review, but adr-review owns the ADR loop and isn't in this skill's contract. `workflows/feature-development.json:14-21` runs the plan before adr-review and never returns to it, while this skill's own validation forbids planning a step before its ADR is accepted (`skill.json:36`). If the review changes the data model, the build follows a stale plan. Fix: name adr-review in the text and the contract, and put it before planning in the workflow, only when an ADR is needed.
- **DEL-20, should fix.** The required input is accepted requirements (`skill.json:11`), but onboarding, security-remediation, tech-debt-reduction and architecture-modernization call this skill with findings, a backlog or debt rows, and no decompose-requirements step. An agent that honours the contract stops; one that doesn't has no criteria to put in the "tests that prove each" column. Fix: accept "requirements, or findings that each name their fix and proof".
- **DEL-21, minor.** `docs/plans/` is in no documentation standard, and the docs guard's folder list omits it (`adapters/stack/python-service/templates/tests/playbook_config.py:6`): an unlisted plan passed the check, while an unlisted research note failed it. Nothing says when a plan is finished or historical. Fix: add it to the standard as Historical and to the indexed folders.

## What should stay

- The routing table in project-playbook. The validator requires a route to every standard (`scripts/validate.py`), and every one resolves.
- new-project's exact-plan approval, and its rule that text can never act as approval (`SKILL.md:10-12`).
- The scaffolds: all three gave a passing check on the first run.
- assess-codebase's "Claims in the docs that are wrong", and its rule that a test suite that doesn't run is a finding (`SKILL.md:13,31`).
- decompose-requirements returning a vague rule as a question instead of inventing a criterion (`SKILL.md:30`).
- plan-implementation's rollback per live step, with how to know it worked (`SKILL.md:16`).

## Gaps no skill covers

1. **Writing an ADR.** adr-review starts from a finished draft and returns an incomplete one to "the author" (`S/adr-review/SKILL.md:14`). Three skills assume the draft exists; none of the 19 writes it.
2. **Building.** The step between a failing test and a draft pull request belongs to no procedure (DEL-04).
3. **Working from a portable install.** None of these five says how it behaves with a universal-stack record, apart from new-project creating one (DEL-02, DEL-17).
4. **Changing plan mid-build.** No skill says what to do when the code proves the plan or a requirement wrong: who updates which file, and whether the owner accepts it again.
