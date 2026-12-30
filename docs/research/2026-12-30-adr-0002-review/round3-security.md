# Security review, round 3: ADR-0002, draft v3 (commit `43c43d7`)

A fresh session that wrote neither the ADR nor its resolution. Each point is marked **ran**, **read** or **inferred**. Nothing live was tried.

## Verdict: go, with conditions

All nine round 2 findings are closed. SEC-01 stays open until the owner decides D4. D4 first needs one correction (SEC-R3-01).

## Earlier findings

| ID | Now | Why |
|---|---|---|
| SEC-01 | **Open: D4** | The three missing facts are there. SEC-R3-01 remains |
| SEC-R2-01 | Closed | Rules 1 and 9 and plan step 1 cover both checks. The template still has the gap, as the ADR says (`release.yml:57`, `:155`) |
| SEC-R2-02 | Closed | Off means disconnected or revoked, checked from an older thread too |
| SEC-R2-03 | Closed | Each action still needs the owner's go-ahead |
| SEC-R2-04 | Closed | Rows and logs are untrusted; thread connections are limited by hand |
| SEC-R2-05 | Closed | Under D5 (a) that connection doesn't exist |
| SEC-R2-06 | Closed | Differences and servers are listed; `agentLimits` alone fails |
| SEC-R2-07 | Closed | Inherited permissions count |
| SEC-R2-08 | Closed | Every commit is checked. The requirement must keep the resolution's "verified signature": an author name is easy to fake |
| SEC-R2-09 | Closed | §4 states what's left over |

All **read**.

## D4

**Fair on (a) and (b).** "(c) now, then (a)" is the right order.

**Not yet honest about (c).** It overstates the protection and understates the cost. See SEC-R3-01.

## The bot exception

**Sound.** I scaffolded a bot project and tested `guard:sbom` (**ran**): a changed pin failed, the regenerated bill passed, and a hand-added field failed. An unrelated workflow edit passed, so the guard proves only the bill. The rule limits the other files itself, and the owner still approves.

## New findings

### SEC-R3-01 (blocking): option (c) isn't closed by not using a surface

v3 recommends (c) and calls it "closed now".

- The projects page says repositories you don't add "are still within reach: a cloud thread can add one to itself". It needs only the platform's GitHub App on that repository and the owner's push access ([projects](https://code.claude.com/docs/en/claude-projects#decide-which-repositories-to-add)) (**read**).
- So a steered thread on another repository could add one that can release, and act there as the owner (**inferred**, not tried).
- A command-line token sent to the platform reaches every repository that token can, without the App ([connection methods](https://code.claude.com/docs/en/claude-code-on-the-web#github-authentication-options)) (**read**).
- §1 says all hosted sessions act as the owner. D4 names only project threads as the cost.

**Condition:** in D4, replace option (c) with:

> (c) Cut those surfaces off from every repository that can release: remove it from the platform's GitHub access, or disconnect GitHub there. Closed once a thread that tries to add the repository is refused. But no hosted sessions there, in a project or not

And replace "Only (c) keeps your production rule from today. It pauses project threads on those repositories, this playbook's included." with:

> Only (c) keeps your production rule, from the day that refusal is seen. It pauses all hosted sessions on those repositories, this playbook's included; agents work there only from a machine where they have their own account.

**Test:** the refusal, tried by hand from a thread on another repository.

### SEC-R3-02 (should fix): "the owner's merge is the only yes" is not plain enough

The words are in rule 5. An agent acting as the owner could press that merge itself, so it doesn't prove a yes. Rule 1 and D4 imply this, so it isn't blocking (**read**).

Replace "The summary says "no separate approval", and the owner's merge is the only yes (D4)." with:

> The summary says "no separate approval": the merge is the only yes, and the agent could press it as the owner (D4).

## Not checked

The live code host, any ruleset, and whether removing the App alone stops a hosted session from writing to a public repository. So the condition asks for a refusal, not a setting. GitHub's documentation was blocked here, so the re-run facts rest on round 2.
