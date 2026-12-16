# Adoption profiles and exceptions

A project takes on as much of the playbook as its risk needs, and no more. It picks one of three profiles, records it in `.playbook.json`, and records any rule it doesn't follow as an exception that expires.

## The profiles

| Profile | What it adds | Suits |
|---|---|---|
| **Lightweight** | The principles, the one-command check, pull requests the owner merges, ADRs for what's hard to undo, an owner-only Release, and proof after each migration | Solo prototypes, scripts and bots, internal tools with few users |
| **Standard** | Lightweight, plus staging before Release, the security baseline's guards, diff-only and design reviews, traceability, close-out and hourly health | Products with users, anything holding personal data. The default |
| **Advanced** | Standard, plus a RACI and review by path, an independent diff-only review of every merge, evidence for stated figures, and cost per accepted task | Multi-agent builds, products that state figures people act on, security tooling |

Each profile is a file, `profiles/<id>.json`, listing its skills and its **gates**: the checks and approvals it requires, each with its risk tier. A gate a profile marks not required can still be used; it just isn't expected. A stack adapter can give a lighter profile more than its gates require, when the templates depend on each other.

## Starting without a stack

The portable initializer displays Foundation, Moderate and Advanced for the stored Lightweight, Standard and Advanced profiles. It recommends provisional Foundation when both purpose and risk are unknown. An unknown implementation never reduces the minimum for a known risk. Confirm applicability and evidence before release. The profile gives no additional authority to act. An existing stack scaffold retains its original defaults and upgrade procedure.

## Choosing and changing

- **Choose by the worst plausible failure**, not by the project's size. A small script that moves money is Advanced; a large static brochure can be Lightweight.
- **The scaffold takes `--profile`**; without it, the stack adapter's default (Standard) applies.
- **Move up when the risk does**: a first real user, personal data, a figure people act on, a second agent. Change `profile` in `.playbook.json`, run the drift upgrade to add the profile's files, and do the profile's new gates from the next change on.
- **Moving down is a decision**: the owner records it in the decision log, with what's being given up.

## Exceptions

A project that doesn't follow a playbook rule records the exception in `.playbook.json`, never only in prose:

```json
"exceptions": [
  { "id": "EX-001", "rule": "security baseline 15: actions pinned to a SHA", "owner": "<owner>",
    "reason": "the vendor publishes no tags; tracked in issue 42", "expires": "2027-03-31" }
]
```

- **Every field is required.** The rule is named by its standard and number, so a reader can find it.
- **Everything expires.** The check fails the day after `expires`, with what to do: renew it with a new reason and date, or remove it and follow the rule. The default length is 90 days for a security rule and 180 for anything else.
- **The owner approves each one**, like any security decision: in the pull request that adds it.
- **An exception is not a project rule.** A rule that's permanently different for this project belongs in `AGENTS.md` `## This project`; an exception is a rule the project means to follow again.

Exceptions to a security rule also go in the risk register, which links the exception's ID.
