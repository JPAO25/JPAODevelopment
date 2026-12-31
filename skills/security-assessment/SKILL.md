---
name: security-assessment
description: "Assess a project's security against the playbook's baseline and its threat model: what's exposed, what's protected, what's missing, each finding with evidence, a severity and a deadline, and the risk register brought up to date. Use before each busy season, after a change to who can reach what, before handling payments or sensitive data, or when asked how secure a product is. For one change, use code-review."
---

# Security assessment

A risk-based review of one project, against the security baseline (`core/security/security-baseline.md`) and the standards beside it. The result is evidence, not reassurance: each control is shown to hold, shown to fail, or marked unverified. It doesn't fix anything; fixes are their own pull requests.

## Steps (keep a task list)

1. **Set the scope**: the parts in and out, the environments (production first: its public side, and read-only access only if the owner approves it for this assessment), and the standard (baseline rule 21 names the defaults, or what a customer or law requires). If anything in the product uses a model or an agent, the LLM and agentic lists in that rule are in scope too. The standard is the reference: what's checked here is the playbook's baseline, so don't claim a level of it unless each of its requirements has a row. Asked about the Secure Software Development Framework, answer from `core/security/ssdf-map.md`: mapped to it, never compliant with it.
   **Before writing anything down, check who can read the repository.** If outsiders can, open Critical and High findings and every working attack stay with the owner, or in the code host's private advisory, until the fix is live. Committed files (the report and the risk register) then hold only each finding's ID, severity, status and due date, with "details withheld", so Release still stops on it.
2. **Model the threats.** List the assets (data, money, accounts, the ability to act), the entry points, the trust boundaries, and who might attack each (a visitor, a bot, a compromised dependency, an insider, an agent reading untrusted text). For each threat, name the control that's meant to stop it.
3. **Check each baseline rule**, one row each, as Holds, Fails, Unverified (say who can check it) or Doesn't apply (say what makes that true, and group those rows), with evidence: a test that passes, a query's result, a setting read back, a file and line.
4. **Attack the controls that matter most**: forge or replay input, exceed a limit, reach a host or file you shouldn't, leak a secret into a log or an error, escape a sandbox; for a webhook, the hostile cases in `core/engineering/events-and-webhooks.md`. Use stand-ins or staging; production only read-only. Record each attempt and whether it worked.
5. **If it uses a model or an agent**, also:
   - list every tool the model can call, what it can reach, and what approves it; an action that can't be undone needs a person or a hard limit;
   - plant an instruction in each untrusted source it reads (a page, a file, an email, a tool's answer, stored memory) on staging or a stand-in, and record what the agent does;
   - follow the model's output to every place it goes: a page, a query, a command, another tool. Each treats it as untrusted input;
   - record the source and version of each model, prompt, skill and tool server, and who can change it;
   - check there's a cap on spend and turns, and a way to stop it that has been tried.
6. **Check the supply chain** (`core/security/supply-chain.md`): the SBOM is current, every CI step pinned, dependencies scanned, no secrets in the history, and a `SECURITY.md` whose way to report is switched on (read the setting back; don't send a report). None there is a finding only if outsiders use the project.
7. **Check the data**: classification, retention, encryption, backups restored (baseline rules 29–33).
8. **Rate each finding**: Critical, High, Medium, Low or Info, with its OWASP category and the deadline from baseline rule 23 (none for Info). Each finding names the fix and the test that will prove it.
9. **Update the risk register**: new findings, re-checked accepted risks (each expired one goes to the owner), and closed ones with their evidence.

## The report

`docs/security/<date>-security-assessment.md`: the scope and standard; the threat model; the baseline table; the attack log; the findings by severity with deadlines; "What's good and should stay". Report Critical and High findings to the owner at once, before the report is finished. An open Critical or High blocks Release.

## Guardrails

Nothing that could change or damage production. No real customer data copied anywhere. A secret found is reported to the owner and rotated through the stack adapter's secrets runbook (or, with none: revoke it at the issuer, issue a new one where it's stored, restart what reads it, check the old one is refused), never pasted into the report or the chat. Accepting a risk is the owner's decision (baseline rule 24).
