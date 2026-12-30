---
name: assess-codebase
description: "Assess an existing codebase before changing it or bringing it onto the playbook: what it is, how it's built and shipped, what's tested, where the risks are, and how far it is from the playbook, as an evidence-backed report with a recommended profile and a first backlog. Use when onboarding a repository, or before a large change to code you haven't read."
---

# Assess a codebase

An honest picture of a repository before anyone changes it: what it does, how it's put together, how it reaches users, what protects it, and what it would take to follow the playbook. Every finding cites a file, a command's output or a measurement read in this session. Nothing is changed; the output is a report and a backlog for the owner to accept.

## Steps (keep a task list)

1. **Map it (Level 0 for the repo).** List the top-level folders, the languages and their share, the entry points, the build and test commands, the CI files, the deploy target and the outside services. Read the README, any `AGENTS.md`, and the newest architecture docs. Note what the docs claim; you'll check it.
2. **Run what exists, safely.** A scratch copy protects the files, not the machine: install hooks and tests run with your access. Read the install hooks and the test settings first. Then install with the repo's own instructions, build and run its tests in an isolated environment with no credentials, and no network once the install is done. If you can't isolate it, don't run it, and record "not run" with the reason. Record each command, how long it took, and the result. A test suite that doesn't run is a finding, not a skipped step.
3. **Trace one real path end to end**: a request or a job from its entry point to storage and back. Draw it as a short diagram. This finds the parts the docs forgot.
4. **Check it against the playbook**, one row per area, each Met, Partly, Missing, **Unverified** (a setting a checkout can't show; say who can check it) or **Doesn't apply** (say why), with the evidence:
   - the one check command, and CI running exactly it;
   - branches, reviews and who can push the main branch;
   - staging, and how production is released and rolled back;
   - secrets: where they live, and a scan of the history for leaks;
   - dependencies: pinned, a lock file, known vulnerabilities, an SBOM;
   - access: what's public, what limits each caller;
   - errors and logging: swallowed errors, logs that hold secrets or personal data;
   - docs: an index, architecture pages that match the code, runbooks;
   - decisions: ADRs or their equivalent; requirements and their tests;
   - fit: whether the language, framework and main dependencies still suit what the product has to do and are still maintained.
5. **Find the risks.** Rank by worst plausible failure: data loss or exposure, money, users locked out, silent wrong answers. Security findings take the severities and deadlines of the baseline (`core/security/security-baseline.md`, rule 23).
6. **Recommend a profile** (Lightweight, Standard or Advanced) by that worst failure, not by size, with one sentence why.
7. **Write the backlog**: what must happen before the playbook's checks can pass, ordered so the first item makes the second cheaper. Each item names its proof. Items that can't be fixed soon are proposed as exceptions with an owner and an expiry.

**Before a large change to a project already on the playbook**, do only steps 1, 3 and 5, for the area the change touches, and hand the result to the **plan-implementation** skill.

## The report

Written outside the assessed repository and given to the owner. It's committed later, in the pull request that brings the project onto the playbook, as

`docs/research/<date>-codebase-assessment.md`: the summary (what it is, the recommended profile, the top three risks); the map and the traced path; the playbook table; the risks with severity; the backlog; "Claims in the docs that are wrong"; and "What's good and should stay". Then the **What's left** block, with the profile and the first backlog items under **Needs you**.

## Guardrails

Read only: no fixes, no commits to the assessed repository, no installs outside a scratch copy, nothing run against live systems. A secret found in the history is reported to the owner at once, never repeated in the report.
