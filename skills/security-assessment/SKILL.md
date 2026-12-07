---
name: security-assessment
description: Assess a project's security against the playbook's baseline and its threat model: what's exposed, what's protected, what's missing, each finding with evidence, a severity and a deadline, and the risk register brought up to date. Use before each busy season, after a change to who can reach what, before handling payments or sensitive data, or when asked how secure something is.
---

# Security assessment

A risk-based review of one project, against the security baseline (`core/security/security-baseline.md`) and the standards beside it. The result is evidence, not reassurance: each control is shown to hold, shown to fail, or marked unverified. It doesn't fix anything; fixes are their own pull requests.

## Steps (keep a task list)

1. **Set the scope**: the parts in and out, the environments (production first, read-only), and the standard (OWASP ASVS 5.0 Level 2 and the OWASP Top 10:2025 by default, or what a customer or law requires).
2. **Model the threats.** List the assets (data, money, accounts, the ability to act), the entry points, the trust boundaries, and who might attack each (a visitor, a bot, a compromised dependency, an insider, an agent reading untrusted text). For each threat, name the control that's meant to stop it.
3. **Check each baseline rule**, one row each, as Holds, Fails or Unverified, with evidence: a test that passes, a query's result, a setting read back, a file and line.
4. **Attack the controls that matter most**: forge or replay input, exceed a limit, reach a host or file you shouldn't, leak a secret into a log or an error, escape a sandbox. Use stand-ins or staging; production only read-only. Record each attempt and whether it worked.
5. **Check the supply chain** (`core/security/supply-chain.md`): the SBOM is current, every CI step pinned, dependencies scanned, no secrets in the history.
6. **Check the data**: classification, retention, encryption, backups restored (baseline rules 29–33).
7. **Rate each finding**: Critical, High, Medium, Low or Info, with its OWASP category and the deadline from baseline rule 23. Each finding names the fix and the test that will prove it.
8. **Update the risk register**: new findings, re-checked accepted risks (each expired one goes to the owner), and closed ones with their evidence.

## The report

`docs/security/<date>-security-assessment.md`: the scope and standard; the threat model; the baseline table; the attack log; the findings by severity with deadlines; "What's good and should stay". Report Critical and High findings to the owner at once, before the report is finished. An open Critical or High blocks Release.

## Guardrails

Nothing that could change or damage production. No real customer data copied anywhere. A secret found is reported to the owner and rotated through the stack adapter's secrets runbook, never pasted into the report or the chat. Accepting a risk is the owner's decision (baseline rule 24).
