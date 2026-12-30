# Workflows

Each workflow chains skills into one end-to-end process. It names skills only by ID, so it never repeats a skill's steps: load each skill as its step comes (`core/process/context-loading.md`). The files are JSON, checked against `schemas/workflow.schema.json` by `scripts/validate.py`: every skill named exists, every step depends only on earlier ones, and every approval gate sits before a real step.

| Workflow | Purpose | Steps | Gates |
|---|---|---|---|
| [`architecture-modernization`](architecture-modernization.json) | Change how a system is built without breaking what it does: decide, plan in releasable steps, and prove each | assess-codebase → performance-review → tech-debt-review → adr-review → plan-implementation → test-generation → project-playbook → code-review → apply-migration → validate-acceptance → close-out → release → consistency-sweep | 3 |
| [`bug-resolution`](bug-resolution.json) | Fix a bug with a test that failed before the fix, and prevent its return | production-incident → test-generation → project-playbook → code-review → apply-migration → release → status-report | 3 |
| [`existing-project-onboarding`](existing-project-onboarding.json) | Bring an existing repository onto the playbook: assess it, adopt the playbook's files for a chosen profile, and work through what fails | assess-codebase → security-assessment → tech-debt-review → new-project → plan-implementation → project-playbook → consistency-sweep → status-report | 2 |
| [`feature-development`](feature-development.json) | Build a feature from a request to production, proved criterion by criterion | decompose-requirements → adr-review → plan-implementation → test-generation → project-playbook → code-review → apply-migration → validate-acceptance → close-out → release | 4 |
| [`lessons-learned-integration`](lessons-learned-integration.json) | Turn what a piece of work taught into a guard, a template or a standard, and promote only what holds across projects | close-out → status-report → consistency-sweep → project-playbook → code-review | 2 |
| [`new-project-initialization`](new-project-initialization.json) | Take a new idea to a scaffolded repository, a first thin requirement, and its first Release | new-project → decompose-requirements → plan-implementation → test-generation → project-playbook → code-review → apply-migration → validate-acceptance → release | 3 |
| [`project-health-assessment`](project-health-assessment.json) | Check how healthy a project is across code, security, performance, UX, debt and delivery, and agree what to do next | status-report → consistency-sweep → security-assessment → performance-review → ux-review → tech-debt-review → status-report | 1 |
| [`security-remediation`](security-remediation.json) | Fix security findings within their deadlines, each with a test that proves the fix | security-assessment → plan-implementation → test-generation → project-playbook → code-review → apply-migration → validate-acceptance → release → status-report | 3 |
| [`software-release`](software-release.json) | Release a staged, smoke-tested commit to production with its migrations applied and a rollback ready | validate-acceptance → security-assessment → apply-migration → release → status-report | 2 |
| [`tech-debt-reduction`](tech-debt-reduction.json) | Pay back the debt that costs most to keep, in small reviewed pieces | tech-debt-review → plan-implementation → test-generation → project-playbook → code-review → release → tech-debt-review | 2 |
| [`ux-improvement`](ux-improvement.json) | Make a task easier for users, accessible to WCAG 2.2 AA, and consistent with the design system | ux-review → decompose-requirements → plan-implementation → test-generation → project-playbook → ux-review → code-review → validate-acceptance → release | 3 |

## Reading a workflow

- **entry**: what must be true to start it.
- **steps**: in order. A step's `dependsOn` lists the earlier steps it needs; steps that don't depend on each other may run in parallel (on an agent team, as separate runs). A `decision` says what's decided after that step and where each answer goes.
- **approvalGates**: before which step the owner must act, at which risk tier (`core/process/roles-and-go-aheads.md`). Nothing at T2 or T3 runs without its gate.
- **outputs** and **completion**: what it produces, and the evidence that it's finished. A workflow isn't done because its steps ran; it's done when every completion item has evidence.

Both modes work the same way: a person follows the steps by hand, or an agent loads each skill in turn and stops at each gate.

## One workflow, two ways to read it

The files are JSON. Here is one of them in JSON and in YAML; open either.

<details>
<summary><b>bug-resolution in JSON</b> (<code>workflows/bug-resolution.json</code>)</summary>

```json
{
  "id": "bug-resolution",
  "version": "3.0.0",
  "purpose": "Fix a bug with a test that failed before the fix, and prevent its return",
  "entry": [
    "a reproducible bug report, or a failing signal"
  ],
  "steps": [
    {
      "skill": "production-incident",
      "decision": "is production affected now? yes: the incident path first; no: go on"
    },
    {
      "skill": "test-generation",
      "dependsOn": [
        0
      ]
    },
    {
      "skill": "project-playbook",
      "dependsOn": [
        1
      ]
    },
    {
      "skill": "code-review",
      "dependsOn": [
        2
      ],
      "decision": "the owner merges either way; then, does it carry a migration? yes: the next step; no: skip it"
    },
    {
      "skill": "apply-migration",
      "dependsOn": [
        3
      ]
    },
    {
      "skill": "release",
      "dependsOn": [
        4
      ]
    },
    {
      "skill": "status-report",
      "dependsOn": [
        5
      ]
    }
  ],
  "approvalGates": [
    {
      "before": 0,
      "tier": "T3",
      "who": "owner: approves any undo on production"
    },
    {
      "before": 4,
      "tier": "T2",
      "who": "owner: merges the fix"
    },
    {
      "before": 5,
      "tier": "T3",
      "who": "owner: presses Release"
    }
  ],
  "outputs": [
    "a failing-then-passing test",
    "the fix, reviewed",
    "a lesson or guard if the bug could recur"
  ],
  "completion": [
    "the test failed before and passes after on main",
    "the fix is live and the signal has cleared",
    "a guard or a lesson row exists if it could recur"
  ]
}
```

</details>

<details>
<summary><b>The same workflow in YAML</b></summary>

```yaml
id: bug-resolution
version: 3.0.0
purpose: "Fix a bug with a test that failed before the fix, and prevent its return"
entry:
  - "a reproducible bug report, or a failing signal"
steps:
  - skill: production-incident
    decision: "is production affected now? yes: the incident path first; no: go on"
  - skill: test-generation
    dependsOn: [0]
  - skill: project-playbook
    dependsOn: [1]
  - skill: code-review
    dependsOn: [2]
    decision: "the owner merges either way; then, does it carry a migration? yes: the next step; no: skip it"
  - skill: apply-migration
    dependsOn: [3]
  - skill: release
    dependsOn: [4]
  - skill: status-report
    dependsOn: [5]
approvalGates:
  - before: 0
    tier: T3
    who: "owner: approves any undo on production"
  - before: 4
    tier: T2
    who: "owner: merges the fix"
  - before: 5
    tier: T3
    who: "owner: presses Release"
outputs:
  - a failing-then-passing test
  - "the fix, reviewed"
  - a lesson or guard if the bug could recur
completion:
  - the test failed before and passes after on main
  - the fix is live and the signal has cleared
  - a guard or a lesson row exists if it could recur
```

</details>
